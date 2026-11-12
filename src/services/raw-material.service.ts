import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { round2, rupeesToPaise } from "@/lib/format";
import { escapeRegex, parseDateRangeFilter } from "@/lib/validation/common";
import { RawMaterial, type IRawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { FabricPurchase } from "@/models/FabricPurchase";
import { recordAuditLog } from "@/models/AuditLog";

export interface HydratedRawMaterialDTO {
  _id: string;
  code: string;
  name: string;
  materialType: "FABRIC" | "TRIM";
  fabricType: string;
  color: string;
  gsm?: number;
  widthInches?: number;
  unit: "METER" | "KG" | "PIECE";
  currentStock: number;
  reorderLevel: number;
  avgCostPerUnitPaise: number;
  lastPurchaseRatePaise: number;
  hsnCode: string;
  gstRate: number;
  isActive: boolean;
  openingStockQty: number;
  totalInwardQty: number;
  totalIssuedQty: number;
  adjustmentsQty: number;
  valuationPaise: number;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  createdAt: string;
  updatedAt: string;
}

export interface RawMaterialMovementDTO {
  _id: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  unit: string;
  unitCostPaise?: number;
  totalValuePaise?: number;
  referenceType: string;
  referenceId?: string;
  referenceNumber?: string;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface RawMaterialPurchaseHistoryDTO {
  _id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNo: string;
  purchaseDate: string;
  quantity: number;
  unit: string;
  ratePerUnitPaise: number;
  gstRate: number;
  lineTotalPaise: number;
  grandTotalPaise: number;
  balancePayablePaise: number;
  status: string;
}

export interface CreateRawMaterialInput {
  code: string;
  name: string;
  materialType: "FABRIC" | "TRIM";
  fabricType: string;
  color: string;
  gsm?: number;
  widthInches?: number;
  unit: "METER" | "KG" | "PIECE";
  reorderLevel: number;
  openingStock: number;
  avgCostPerUnit: number;
  hsnCode: string;
  gstRate: number;
  isActive: boolean;
}

export interface MaterialActor {
  id: string;
  username: string;
  name: string;
  role: string;
}

export interface ListRawMaterialsOptions {
  activeOnly?: boolean;
  includeInactive?: boolean;
  search?: string | null;
  materialType?: string | null;
  fabricType?: string | null;
  color?: string | null;
  stockStatus?: string | null;
  from?: string | null;
  to?: string | null;
  id?: string;
}

export async function listHydratedRawMaterials(
  options: ListRawMaterialsOptions = {}
): Promise<HydratedRawMaterialDTO[]> {
  const filter: Record<string, unknown> = { isDeleted: false };

  if (options.id) {
    filter._id = new Types.ObjectId(options.id);
  }
  if (options.activeOnly) {
    filter.isActive = true;
  } else if (options.includeInactive === false) {
    filter.isActive = true;
  }
  if (options.materialType && options.materialType !== "ALL") {
    filter.materialType = options.materialType;
  }
  if (options.fabricType && options.fabricType !== "ALL") {
    filter.fabricType = new RegExp(`^${escapeRegex(options.fabricType)}$`, "i");
  }
  if (options.color && options.color !== "ALL") {
    filter.color = new RegExp(`^${escapeRegex(options.color)}$`, "i");
  }
  if (options.search && options.search.trim()) {
    const safeRegex = new RegExp(escapeRegex(options.search.trim()), "i");
    filter.$or = [
      { code: safeRegex },
      { name: safeRegex },
      { fabricType: safeRegex },
      { color: safeRegex },
    ];
  }

  const materials = await RawMaterial.find(filter)
    .sort({ isActive: -1, name: 1 })
    .lean();

  if (materials.length === 0) return [];

  const materialIds = materials.map((m) => m._id);
  const dateRange = parseDateRangeFilter(options.from, options.to);

  const matchStage: Record<string, unknown> = {
    itemType: "RAW_MATERIAL",
    rawMaterialId: { $in: materialIds },
  };
  if (dateRange) {
    matchStage.createdAt = dateRange;
  }

  const aggRows = await StockMovement.aggregate<{
    _id: { rawMaterialId: Types.ObjectId; movementType: string };
    totalDelta: number;
    count: number;
  }>([
    { $match: matchStage },
    {
      $group: {
        _id: {
          rawMaterialId: "$rawMaterialId",
          movementType: "$movementType",
        },
        totalDelta: { $sum: "$quantityDelta" },
        count: { $sum: 1 },
      },
    },
  ]);

  const metricsById = new Map<
    string,
    {
      opening: number;
      inward: number;
      issued: number;
      adjustments: number;
      movementCount: number;
    }
  >();

  for (const row of aggRows) {
    const matId = row._id.rawMaterialId.toString();
    const bucket = metricsById.get(matId) ?? {
      opening: 0,
      inward: 0,
      issued: 0,
      adjustments: 0,
      movementCount: 0,
    };
    bucket.movementCount += row.count;

    switch (row._id.movementType) {
      case "OPENING_STOCK":
        bucket.opening += row.totalDelta;
        break;
      case "PURCHASE_IN":
        bucket.inward += row.totalDelta;
        break;
      case "JOB_ISSUE":
        bucket.issued += Math.abs(row.totalDelta);
        break;
      case "JOB_RETURN":
        bucket.issued = round2(bucket.issued - row.totalDelta);
        break;
      case "ADJUSTMENT_IN":
      case "ADJUSTMENT_OUT":
        bucket.adjustments += row.totalDelta;
        break;
      default:
        break;
    }

    metricsById.set(matId, bucket);
  }

  const hydrated: HydratedRawMaterialDTO[] = materials.map((m) => {
    const idStr = m._id.toString();
    const stats = metricsById.get(idStr);
    const available = round2(m.currentStock || 0);

    let openingStockQty = round2(stats?.opening ?? 0);
    const totalInwardQty = round2(stats?.inward ?? 0);
    const totalIssuedQty = round2(stats?.issued ?? 0);
    const adjustmentsQty = round2(stats?.adjustments ?? 0);

    // For legacy seeded docs created directly in Mongo without an OPENING_STOCK movement row
    if (!dateRange && (!stats || stats.movementCount === 0) && available > 0) {
      openingStockQty = available;
    }

    const avgCost = m.avgCostPerUnitPaise || 0;
    const valuationPaise = Math.round(available * avgCost);
    const stockStatus: HydratedRawMaterialDTO["stockStatus"] =
      available <= 0
        ? "OUT_OF_STOCK"
        : available <= (m.reorderLevel ?? 0)
          ? "LOW_STOCK"
          : "IN_STOCK";

    return {
      _id: idStr,
      code: m.code,
      name: m.name,
      materialType: m.materialType,
      fabricType: m.fabricType,
      color: m.color,
      gsm: m.gsm,
      widthInches: m.widthInches,
      unit: m.unit,
      currentStock: available,
      reorderLevel: m.reorderLevel,
      avgCostPerUnitPaise: avgCost,
      lastPurchaseRatePaise: m.lastPurchaseRatePaise || 0,
      hsnCode: m.hsnCode,
      gstRate: m.gstRate,
      isActive: m.isActive,
      openingStockQty,
      totalInwardQty,
      totalIssuedQty,
      adjustmentsQty,
      valuationPaise,
      stockStatus,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    };
  });

  if (options.stockStatus && options.stockStatus !== "ALL") {
    return hydrated.filter((m) => m.stockStatus === options.stockStatus);
  }

  return hydrated;
}

export async function getRawMaterialDetail(
  id: string,
  options: { from?: string | null; to?: string | null; movementType?: string | null } = {}
): Promise<{
  material: HydratedRawMaterialDTO;
  movements: RawMaterialMovementDTO[];
  purchases: RawMaterialPurchaseHistoryDTO[];
}> {
  const list = await listHydratedRawMaterials({
    id,
    includeInactive: true,
  });
  const material = list[0];
  if (!material) {
    throw new ApiError(404, "Raw material not found");
  }

  const movementFilter: Record<string, unknown> = {
    itemType: "RAW_MATERIAL",
    rawMaterialId: new Types.ObjectId(id),
  };
  const dateRange = parseDateRangeFilter(options.from, options.to);
  if (dateRange) {
    movementFilter.createdAt = dateRange;
  }
  if (options.movementType && options.movementType !== "ALL") {
    movementFilter.movementType = options.movementType;
  }

  const purchaseFilter: Record<string, unknown> = {
    "items.rawMaterialId": new Types.ObjectId(id),
  };
  if (dateRange) {
    purchaseFilter.purchaseDate = dateRange;
  }

  const [movementDocs, purchaseDocs] = await Promise.all([
    StockMovement.find(movementFilter).sort({ createdAt: -1 }).limit(150).lean(),
    FabricPurchase.find(purchaseFilter)
      .sort({ purchaseDate: -1, createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const movements: RawMaterialMovementDTO[] = movementDocs.map((mv) => ({
    _id: mv._id.toString(),
    movementType: mv.movementType,
    quantityDelta: mv.quantityDelta,
    balanceAfter: mv.balanceAfter,
    unit: mv.unit,
    unitCostPaise: mv.unitCostPaise,
    totalValuePaise: mv.totalValuePaise,
    referenceType: mv.referenceType,
    referenceId: mv.referenceId?.toString(),
    referenceNumber: mv.referenceNumber,
    notes: mv.notes,
    createdByName: mv.createdByName,
    createdAt: mv.createdAt.toISOString(),
  }));

  const purchases: RawMaterialPurchaseHistoryDTO[] = [];
  for (const p of purchaseDocs) {
    for (const item of p.items) {
      if (item.rawMaterialId.toString() === id) {
        purchases.push({
          _id: p._id.toString(),
          purchaseNumber: p.purchaseNumber,
          supplierId: p.supplierId.toString(),
          supplierName: p.supplierName,
          supplierInvoiceNo: p.supplierInvoiceNo,
          purchaseDate: p.purchaseDate.toISOString(),
          quantity: item.quantity,
          unit: item.unit,
          ratePerUnitPaise: item.ratePerUnitPaise,
          gstRate: item.gstRate,
          lineTotalPaise: item.lineTotalPaise,
          grandTotalPaise: p.grandTotalPaise,
          balancePayablePaise: p.balancePayablePaise,
          status: p.status,
        });
      }
    }
  }

  return { material, movements, purchases };
}

export async function createRawMaterialWithOpeningStock(params: {
  actor: MaterialActor;
  input: CreateRawMaterialInput;
  session: ClientSession;
}): Promise<HydratedRawMaterialDTO> {
  const { actor, input, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const openingQty = round2(input.openingStock ?? 0);
  const avgCostPaise = rupeesToPaise(input.avgCostPerUnit ?? 0);

  const [created] = await RawMaterial.create(
    [
      {
        code: input.code,
        name: input.name,
        materialType: input.materialType,
        fabricType: input.fabricType,
        color: input.color,
        gsm: input.gsm,
        widthInches: input.widthInches,
        unit: input.unit,
        reorderLevel: input.reorderLevel,
        avgCostPerUnitPaise: avgCostPaise,
        lastPurchaseRatePaise: openingQty > 0 ? avgCostPaise : 0,
        hsnCode: input.hsnCode,
        gstRate: input.gstRate,
        isActive: input.isActive,
        currentStock: openingQty,
        createdBy: actorId,
      },
    ],
    { session }
  );

  if (openingQty > 0) {
    await StockMovement.create(
      [
        {
          itemType: "RAW_MATERIAL",
          rawMaterialId: created._id,
          color: created.color,
          skuLabel: `${created.code} (${created.name})`,
          movementType: "OPENING_STOCK",
          quantityDelta: openingQty,
          balanceAfter: openingQty,
          unit: created.unit,
          unitCostPaise: avgCostPaise,
          totalValuePaise: Math.round(openingQty * avgCostPaise),
          referenceType: "OPENING_BALANCE",
          referenceId: created._id,
          referenceNumber: created.code,
          notes: "Initial opening stock on material creation",
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  }

  await recordAuditLog(
    {
      actor,
      action: "RAW_MATERIAL_CREATED",
      entityType: "RAW_MATERIAL",
      entityId: created._id.toString(),
      entityLabel: created.code,
      summary: `Created raw material ${created.code} — ${created.name}${
        openingQty > 0 ? ` (Opening stock: ${openingQty} ${created.unit})` : ""
      }`,
      metadata: {
        openingStock: openingQty,
        avgCostPerUnitPaise: avgCostPaise,
      },
    },
    session
  );

  const doc = created as IRawMaterial;
  return {
    _id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    materialType: doc.materialType,
    fabricType: doc.fabricType,
    color: doc.color,
    gsm: doc.gsm,
    widthInches: doc.widthInches,
    unit: doc.unit,
    currentStock: doc.currentStock,
    reorderLevel: doc.reorderLevel,
    avgCostPerUnitPaise: doc.avgCostPerUnitPaise,
    lastPurchaseRatePaise: doc.lastPurchaseRatePaise,
    hsnCode: doc.hsnCode,
    gstRate: doc.gstRate,
    isActive: doc.isActive,
    openingStockQty: openingQty,
    totalInwardQty: 0,
    totalIssuedQty: 0,
    adjustmentsQty: 0,
    valuationPaise: Math.round(doc.currentStock * doc.avgCostPerUnitPaise),
    stockStatus:
      doc.currentStock <= 0
        ? "OUT_OF_STOCK"
        : doc.currentStock <= doc.reorderLevel
          ? "LOW_STOCK"
          : "IN_STOCK",
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
