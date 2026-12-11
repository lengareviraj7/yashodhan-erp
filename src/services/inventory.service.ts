import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatPaiseINR } from "@/lib/format";
import { escapeRegex, parseDateRangeFilter } from "@/lib/validation/common";
import {
  calculateColourSetInventoryBreakdown,
  compareShirtSizes,
  type ColourSizeSetBreakdownResult,
} from "@/lib/domain/product-pricing";
import { ProductStyle, type ProductStyleStatus } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { StockMovement } from "@/models/StockMovement";
import { ProductionReceipt } from "@/models/ProductionReceipt";
import { getNextSequence } from "@/models/InvoiceCounter";
import { getShopSettings } from "@/models/ShopSettings";
import { recordAuditLog } from "@/models/AuditLog";

export type InventoryStockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export type FinishedAdjustmentAction =
  | "INCREASE_SELLABLE"
  | "DECREASE_SELLABLE"
  | "MARK_DAMAGED"
  | "WRITE_OFF_DEFECTIVE"
  | "RESTORE_DEFECTIVE";

export interface InventoryVariantDTO {
  _id: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  sku: string;
  currentStock: number;
  defectiveStock: number;
  minStockLevel: number;
  looseQty: number;
  stockStatus: InventoryStockStatus;
  isActive: boolean;
  wholesaleRatePaise: number;
  mrpPaise: number;
  costPricePaise?: number;
  costValuationPaise?: number;
  wholesaleValuationPaise: number;
}

export interface InventoryColourGroupDTO {
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  totalSellablePieces: number;
  totalDefectivePieces: number;
  completeSetsAvailable: number;
  loosePieces: number;
  limitingSize: string | null;
  primarySetName: string | null;
  costValuationPaise?: number;
  wholesaleValuationPaise: number;
  lowStockCount: number;
  outOfStockCount: number;
  variants: InventoryVariantDTO[];
  sizeSets: ColourSizeSetBreakdownResult[];
}

export interface InventoryProductDTO {
  _id: string;
  styleCode: string;
  name: string;
  category: string;
  fabricType: string;
  referenceImageUrl: string;
  status: ProductStyleStatus;
  isActive: boolean;
  colorsCount: number;
  totalSellablePieces: number;
  totalDefectivePieces: number;
  totalCompleteSets: number;
  totalLoosePieces: number;
  costValuationPaise?: number;
  wholesaleValuationPaise: number;
  lowStockCount: number;
  outOfStockCount: number;
  colorGroups: InventoryColourGroupDTO[];
}

export interface InventoryOverviewSummaryDTO {
  totalShirtPieces: number;
  totalStyles: number;
  totalStyleColors: number;
  distinctColorsCount: number;
  totalCompleteSets: number;
  totalLoosePieces: number;
  totalCostValuationPaise?: number;
  totalWholesaleValuationPaise: number;
  lowStockVariantsCount: number;
  outOfStockVariantsCount: number;
  lowOrOutVariantsCount: number;
  totalDefectivePieces: number;
  defectiveVariantsCount: number;
}

export interface InventoryOverviewResponseDTO {
  summary: InventoryOverviewSummaryDTO;
  products: InventoryProductDTO[];
  lowStockAlerts: InventoryVariantDTO[];
  defectiveVariants: InventoryVariantDTO[];
  filterOptions: {
    styles: Array<{ _id: string; styleCode: string; name: string }>;
    colors: string[];
    sizes: string[];
    defaultSizes: string[];
  };
}

export interface FinishedMovementDTO {
  _id: string;
  itemType: string;
  stockBucket: "SELLABLE" | "DEFECTIVE";
  productStyleId?: string;
  productVariantId?: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  skuLabel: string;
  movementType: string;
  movementLabel: string;
  quantityDelta: number;
  balanceAfter: number;
  unit: string;
  unitCostPaise?: number;
  totalValuePaise?: number;
  referenceType: string;
  referenceId?: string;
  referenceNumber: string;
  referenceHref?: string;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface FinishedMovementSummaryDTO {
  openingStockQty: number;
  productionReceiptsQty: number;
  salesOutQty: number;
  salesReturnsQty: number;
  damagedDefectiveQty: number;
  manualAdjustmentsNetQty: number;
  currentSellableBalance: number;
  currentDefectiveBalance: number;
}

function resolveStockStatus(
  currentStock: number,
  minStockLevel: number
): InventoryStockStatus {
  if (currentStock <= 0) return "OUT_OF_STOCK";
  if (currentStock <= minStockLevel) return "LOW_STOCK";
  return "IN_STOCK";
}

function getMovementLabel(
  movementType: string,
  stockBucket: string,
  notes: string
): string {
  switch (movementType) {
    case "OPENING_STOCK":
      return "Opening Stock";
    case "JOB_RECEIVE":
      return "Production Receipt";
    case "JOB_DEFECTIVE":
      return "Damaged (Production)";
    case "SALE_OUT":
      return "Wholesale Sale";
    case "SALES_RETURN":
      return "Sales Return";
    case "ADJUSTMENT_IN":
      if (stockBucket === "DEFECTIVE") return "Damaged Stock (+)";
      if (notes.toLowerCase().includes("restored")) return "Restored to Sellable";
      return "Manual Adjustment (+)";
    case "ADJUSTMENT_OUT":
      if (stockBucket === "DEFECTIVE") return "Defective Write-Off / Restore";
      if (notes.toLowerCase().includes("damaged")) return "Marked Damaged (-)";
      return "Manual Adjustment (-)";
    default:
      return movementType.replaceAll("_", " ");
  }
}

export interface InventoryOverviewOptions {
  search?: string | null;
  productStyleId?: string | null;
  color?: string | null;
  size?: string | null;
  stockStatus?: string | null;
  includeInactive?: boolean;
  canViewCost: boolean;
}

export async function getFinishedGoodsInventoryOverview(
  options: InventoryOverviewOptions
): Promise<InventoryOverviewResponseDTO> {
  const settings = await getShopSettings();
  const preferredSizes = settings.defaultSizes ?? ["S", "M", "L", "XL", "XXL", "3XL"];

  const styleFilter: Record<string, unknown> = { isDeleted: false };
  if (!options.includeInactive) {
    styleFilter.status = "ACTIVE";
  }
  if (options.productStyleId && options.productStyleId !== "ALL") {
    styleFilter._id = new Types.ObjectId(options.productStyleId);
  }

  const allStylesDocs = await ProductStyle.find({
    isDeleted: false,
    ...(options.includeInactive ? {} : { status: "ACTIVE" }),
  })
    .select("styleCode name category fabricType referenceImageUrl status")
    .sort({ name: 1 })
    .lean();

  const matchingStyleDocs = options.productStyleId && options.productStyleId !== "ALL"
    ? allStylesDocs.filter((s) => s._id.toString() === options.productStyleId)
    : allStylesDocs;

  const styleIds = matchingStyleDocs.map((s) => s._id);

  const variantFilter: Record<string, unknown> = {
    isDeleted: false,
    productStyleId: { $in: styleIds },
  };
  if (!options.includeInactive) {
    variantFilter.isActive = true;
  }

  const [variantDocs, sizeSetDocs] = await Promise.all([
    styleIds.length > 0
      ? ProductVariant.find(variantFilter).lean()
      : Promise.resolve([]),
    styleIds.length > 0
      ? SizeSet.find({
          productStyleId: { $in: styleIds },
          isDeleted: false,
          isActive: true,
        }).lean()
      : Promise.resolve([]),
  ]);

  const colorOptionSet = new Set<string>();
  const sizeOptionSet = new Set<string>();
  for (const v of variantDocs) {
    if (v.color) colorOptionSet.add(v.color);
    if (v.size) sizeOptionSet.add(v.size);
  }

  const variantsByStyleColor = new Map<string, typeof variantDocs>();
  for (const v of variantDocs) {
    const key = `${v.productStyleId.toString()}::${v.color.trim().toLowerCase()}`;
    const bucket = variantsByStyleColor.get(key) ?? [];
    bucket.push(v);
    variantsByStyleColor.set(key, bucket);
  }

  const setsByStyleColor = new Map<string, typeof sizeSetDocs>();
  for (const ss of sizeSetDocs) {
    const key = `${ss.productStyleId.toString()}::${ss.color.trim().toLowerCase()}`;
    const bucket = setsByStyleColor.get(key) ?? [];
    bucket.push(ss);
    setsByStyleColor.set(key, bucket);
  }

  const searchQ = options.search?.trim().toLowerCase() ?? "";
  const filterColor =
    options.color && options.color !== "ALL"
      ? options.color.trim().toLowerCase()
      : "";
  const filterSize =
    options.size && options.size !== "ALL"
      ? options.size.trim().toUpperCase()
      : "";
  const filterStatus =
    options.stockStatus && options.stockStatus !== "ALL"
      ? options.stockStatus
      : "";

  const products: InventoryProductDTO[] = [];
  const lowStockAlerts: InventoryVariantDTO[] = [];
  const defectiveVariants: InventoryVariantDTO[] = [];
  const globalDistinctColors = new Set<string>();

  let totalShirtPieces = 0;
  let totalStyleColors = 0;
  let totalCompleteSets = 0;
  let totalLoosePieces = 0;
  let totalCostValuationPaise = 0;
  let totalWholesaleValuationPaise = 0;
  let lowStockVariantsCount = 0;
  let outOfStockVariantsCount = 0;
  let totalDefectivePieces = 0;

  for (const style of matchingStyleDocs) {
    const sid = style._id.toString();
    const styleColors = new Map<string, string>();
    for (const v of variantDocs) {
      if (v.productStyleId.toString() === sid) {
        const norm = v.color.trim().toLowerCase();
        if (!styleColors.has(norm)) styleColors.set(norm, v.color);
      }
    }

    const styleMatchSearch =
      !searchQ ||
      style.name.toLowerCase().includes(searchQ) ||
      style.styleCode.toLowerCase().includes(searchQ) ||
      style.fabricType.toLowerCase().includes(searchQ);

    const colorGroups: InventoryColourGroupDTO[] = [];
    let styleSellable = 0;
    let styleDefective = 0;
    let styleSets = 0;
    let styleLoose = 0;
    let styleCostVal = 0;
    let styleWholesaleVal = 0;
    let styleLow = 0;
    let styleOut = 0;

    const sortedColorKeys = Array.from(styleColors.entries()).sort((a, b) =>
      a[1].localeCompare(b[1])
    );

    for (const [normColor, displayColor] of sortedColorKeys) {
      if (filterColor && normColor !== filterColor) continue;

      const rawGroupVariants = variantsByStyleColor.get(`${sid}::${normColor}`) ?? [];
      const rawGroupSets = setsByStyleColor.get(`${sid}::${normColor}`) ?? [];

      // Full set availability MUST be calculated using ALL sizes of that product+color
      const breakdown = calculateColourSetInventoryBreakdown({
        variants: rawGroupVariants.map((v) => ({
          productVariantId: v._id.toString(),
          size: v.size,
          currentStock: v.currentStock || 0,
          isVariantActive: v.isActive,
        })),
        sizeSets: rawGroupSets.map((ss) => ({
          _id: ss._id.toString(),
          setName: ss.setName,
          setCode: ss.setCode || "",
          isDefault: Boolean(ss.isDefault),
          items: ss.items.map((it) => ({
            productVariantId: it.productVariantId?.toString(),
            size: it.size,
            qty: it.qty,
          })),
        })),
      });

      const sortedRawVariants = [...rawGroupVariants].sort((a, b) =>
        compareShirtSizes(a.size, b.size, preferredSizes)
      );

      const visibleVariants: InventoryVariantDTO[] = [];
      for (const v of sortedRawVariants) {
        const status = resolveStockStatus(v.currentStock || 0, v.minStockLevel ?? 10);
        const defStock = v.defectiveStock ?? 0;

        if (filterSize && v.size.trim().toUpperCase() !== filterSize) continue;

        if (filterStatus === "IN_STOCK" && status !== "IN_STOCK") continue;
        if (filterStatus === "LOW_STOCK" && status !== "LOW_STOCK" && status !== "OUT_OF_STOCK") {
          continue;
        }
        if (filterStatus === "OUT_OF_STOCK" && status !== "OUT_OF_STOCK") continue;
        if (filterStatus === "HAS_DEFECTIVE" && defStock <= 0) continue;

        if (
          searchQ &&
          !styleMatchSearch &&
          !v.color.toLowerCase().includes(searchQ) &&
          !v.sku.toLowerCase().includes(searchQ) &&
          !v.size.toLowerCase().includes(searchQ)
        ) {
          continue;
        }

        const vid = v._id.toString();
        const curr = v.currentStock || 0;
        const costVal = curr * (v.costPricePaise || 0);
        const wholesaleVal = curr * (v.wholesaleRatePaise || 0);

        const dto: InventoryVariantDTO = {
          _id: vid,
          productStyleId: sid,
          styleCode: style.styleCode,
          productName: style.name,
          color: v.color,
          size: v.size,
          sku: v.sku,
          currentStock: curr,
          defectiveStock: defStock,
          minStockLevel: v.minStockLevel ?? 10,
          looseQty: breakdown.looseByVariantId[vid] ?? curr,
          stockStatus: status,
          isActive: v.isActive,
          wholesaleRatePaise: v.wholesaleRatePaise || 0,
          mrpPaise: v.mrpPaise || 0,
          wholesaleValuationPaise: wholesaleVal,
          ...(options.canViewCost
            ? {
                costPricePaise: v.costPricePaise || 0,
                costValuationPaise: costVal,
              }
            : {}),
        };

        visibleVariants.push(dto);

        if (status === "LOW_STOCK") lowStockVariantsCount++;
        if (status === "OUT_OF_STOCK") outOfStockVariantsCount++;
        if (status === "LOW_STOCK" || status === "OUT_OF_STOCK") {
          lowStockAlerts.push(dto);
        }
        if (defStock > 0) {
          defectiveVariants.push(dto);
        }
      }

      if (visibleVariants.length === 0) continue;

      const groupSellable = visibleVariants.reduce(
        (s, v) => s + v.currentStock,
        0
      );
      const groupDefective = visibleVariants.reduce(
        (s, v) => s + v.defectiveStock,
        0
      );
      const groupCostVal = visibleVariants.reduce(
        (s, v) => s + (v.costValuationPaise ?? 0),
        0
      );
      const groupWholesaleVal = visibleVariants.reduce(
        (s, v) => s + v.wholesaleValuationPaise,
        0
      );
      const groupLow = visibleVariants.filter(
        (v) => v.stockStatus === "LOW_STOCK"
      ).length;
      const groupOut = visibleVariants.filter(
        (v) => v.stockStatus === "OUT_OF_STOCK"
      ).length;

      // If filtering by size/status, loose pieces still reflects full set reservation when unfiltered, or adjusted sellable
      const groupSets = breakdown.completeSetsAvailable;
      const groupLoose = filterSize || filterStatus
        ? visibleVariants.reduce((s, v) => s + v.looseQty, 0)
        : breakdown.loosePieces;

      colorGroups.push({
        productStyleId: sid,
        styleCode: style.styleCode,
        productName: style.name,
        color: displayColor,
        totalSellablePieces: groupSellable,
        totalDefectivePieces: groupDefective,
        completeSetsAvailable: groupSets,
        loosePieces: groupLoose,
        limitingSize: breakdown.limitingSize,
        primarySetName: breakdown.primarySet?.setName ?? null,
        wholesaleValuationPaise: groupWholesaleVal,
        ...(options.canViewCost ? { costValuationPaise: groupCostVal } : {}),
        lowStockCount: groupLow,
        outOfStockCount: groupOut,
        variants: visibleVariants,
        sizeSets: breakdown.setBreakdowns,
      });

      globalDistinctColors.add(normColor);
      totalStyleColors++;
      styleSellable += groupSellable;
      styleDefective += groupDefective;
      styleSets += groupSets;
      styleLoose += groupLoose;
      styleCostVal += groupCostVal;
      styleWholesaleVal += groupWholesaleVal;
      styleLow += groupLow;
      styleOut += groupOut;
    }

    if (colorGroups.length === 0) continue;

    products.push({
      _id: sid,
      styleCode: style.styleCode,
      name: style.name,
      category: style.category,
      fabricType: style.fabricType,
      referenceImageUrl: style.referenceImageUrl || "",
      status: style.status,
      isActive: style.status === "ACTIVE",
      colorsCount: colorGroups.length,
      totalSellablePieces: styleSellable,
      totalDefectivePieces: styleDefective,
      totalCompleteSets: styleSets,
      totalLoosePieces: styleLoose,
      wholesaleValuationPaise: styleWholesaleVal,
      ...(options.canViewCost ? { costValuationPaise: styleCostVal } : {}),
      lowStockCount: styleLow,
      outOfStockCount: styleOut,
      colorGroups,
    });

    totalShirtPieces += styleSellable;
    totalDefectivePieces += styleDefective;
    totalCompleteSets += styleSets;
    totalLoosePieces += styleLoose;
    totalCostValuationPaise += styleCostVal;
    totalWholesaleValuationPaise += styleWholesaleVal;
  }

  lowStockAlerts.sort((a, b) => a.currentStock - b.currentStock);
  defectiveVariants.sort((a, b) => b.defectiveStock - a.defectiveStock);

  return {
    summary: {
      totalShirtPieces,
      totalStyles: products.length,
      totalStyleColors,
      distinctColorsCount: globalDistinctColors.size,
      totalCompleteSets,
      totalLoosePieces,
      ...(options.canViewCost
        ? { totalCostValuationPaise }
        : {}),
      totalWholesaleValuationPaise,
      lowStockVariantsCount,
      outOfStockVariantsCount,
      lowOrOutVariantsCount: lowStockVariantsCount + outOfStockVariantsCount,
      totalDefectivePieces,
      defectiveVariantsCount: defectiveVariants.length,
    },
    products,
    lowStockAlerts,
    defectiveVariants,
    filterOptions: {
      styles: allStylesDocs.map((s) => ({
        _id: s._id.toString(),
        styleCode: s.styleCode,
        name: s.name,
      })),
      colors: Array.from(colorOptionSet).sort((a, b) => a.localeCompare(b)),
      sizes: Array.from(sizeOptionSet).sort((a, b) =>
        compareShirtSizes(a, b, preferredSizes)
      ),
      defaultSizes: preferredSizes,
    },
  };
}

export interface ListFinishedMovementsOptions {
  productStyleId?: string | null;
  productVariantId?: string | null;
  color?: string | null;
  size?: string | null;
  movementType?: string | null;
  stockBucket?: string | null;
  search?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  canViewCost: boolean;
}

export async function listFinishedGoodsMovements(
  options: ListFinishedMovementsOptions
): Promise<{
  movements: FinishedMovementDTO[];
  summary: FinishedMovementSummaryDTO;
}> {
  const filter: Record<string, unknown> = { itemType: "FINISHED_GOOD" };

  if (options.productStyleId && options.productStyleId !== "ALL") {
    filter.productStyleId = new Types.ObjectId(options.productStyleId);
  }
  if (options.productVariantId && options.productVariantId !== "ALL") {
    filter.productVariantId = new Types.ObjectId(options.productVariantId);
  }
  if (options.color && options.color !== "ALL") {
    filter.color = new RegExp(`^${escapeRegex(options.color.trim())}$`, "i");
  }
  if (options.size && options.size !== "ALL") {
    filter.size = options.size.trim().toUpperCase();
  }
  if (options.stockBucket === "SELLABLE" || options.stockBucket === "DEFECTIVE") {
    filter.stockBucket = options.stockBucket;
  }

  const mvType = options.movementType?.trim();
  if (mvType && mvType !== "ALL") {
    if (mvType === "DAMAGED") {
      filter.$or = [
        { movementType: "JOB_DEFECTIVE" },
        { stockBucket: "DEFECTIVE", movementType: "ADJUSTMENT_IN" },
        { stockBucket: "DEFECTIVE", movementType: "ADJUSTMENT_OUT" },
      ];
    } else if (mvType === "MANUAL_ADJUSTMENTS") {
      filter.movementType = { $in: ["ADJUSTMENT_IN", "ADJUSTMENT_OUT"] };
    } else {
      filter.movementType = mvType;
    }
  }

  const dateRange = parseDateRangeFilter(options.from, options.to);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  if (options.search && options.search.trim()) {
    const regex = new RegExp(escapeRegex(options.search.trim().slice(0, 60)), "i");
    const searchClause = [
      { skuLabel: regex },
      { color: regex },
      { size: regex },
      { referenceNumber: regex },
      { notes: regex },
      { createdByName: regex },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or as Record<string, unknown>[] }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }

  const limit = Math.min(Math.max(options.limit ?? 120, 1), 300);

  // Build summary filter (scoped by product/variant/color/size/date if set, across both buckets)
  const summaryFilter: Record<string, unknown> = { itemType: "FINISHED_GOOD" };
  if (filter.productStyleId) summaryFilter.productStyleId = filter.productStyleId;
  if (filter.productVariantId) summaryFilter.productVariantId = filter.productVariantId;
  if (filter.color) summaryFilter.color = filter.color;
  if (filter.size) summaryFilter.size = filter.size;
  if (filter.createdAt) summaryFilter.createdAt = filter.createdAt;

  const variantBalanceFilter: Record<string, unknown> = { isDeleted: false };
  if (filter.productStyleId) variantBalanceFilter.productStyleId = filter.productStyleId;
  if (filter.productVariantId) variantBalanceFilter._id = filter.productVariantId;
  if (filter.color) variantBalanceFilter.color = filter.color;
  if (filter.size) variantBalanceFilter.size = filter.size;

  const [movementDocs, summaryAgg, balanceAgg] = await Promise.all([
    StockMovement.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
    StockMovement.aggregate<{
      _id: { movementType: string; stockBucket: string };
      qtySum: number;
    }>([
      { $match: summaryFilter },
      {
        $group: {
          _id: { movementType: "$movementType", stockBucket: "$stockBucket" },
          qtySum: { $sum: "$quantityDelta" },
        },
      },
    ]),
    ProductVariant.aggregate<{
      sellable: number;
      defective: number;
    }>([
      { $match: variantBalanceFilter },
      {
        $group: {
          _id: null,
          sellable: { $sum: "$currentStock" },
          defective: { $sum: "$defectiveStock" },
        },
      },
    ]),
  ]);

  const styleIds = Array.from(
    new Set(
      movementDocs
        .map((m) => m.productStyleId?.toString())
        .filter((v): v is string => Boolean(v))
    )
  ).map((id) => new Types.ObjectId(id));

  const receiptIds = Array.from(
    new Set(
      movementDocs
        .filter((m) => m.referenceType === "PRODUCTION_RECEIPT" && m.referenceId)
        .map((m) => m.referenceId!.toString())
    )
  ).map((id) => new Types.ObjectId(id));

  const [styles, receipts] = await Promise.all([
    styleIds.length > 0
      ? ProductStyle.find({ _id: { $in: styleIds } })
          .select("styleCode name")
          .lean()
      : Promise.resolve([]),
    receiptIds.length > 0
      ? ProductionReceipt.find({ _id: { $in: receiptIds } })
          .select("jobWorkOrderId")
          .lean()
      : Promise.resolve([]),
  ]);

  const styleMap = new Map(styles.map((s) => [s._id.toString(), s]));
  const receiptOrderMap = new Map(
    receipts.map((r) => [r._id.toString(), r.jobWorkOrderId.toString()])
  );

  const movements: FinishedMovementDTO[] = movementDocs.map((m) => {
    const sid = m.productStyleId?.toString();
    const style = sid ? styleMap.get(sid) : undefined;
    const bucket = (m.stockBucket ?? "SELLABLE") as "SELLABLE" | "DEFECTIVE";

    let referenceHref: string | undefined;
    if (m.referenceType === "PRODUCTION_RECEIPT" && m.referenceId) {
      const orderId = receiptOrderMap.get(m.referenceId.toString());
      if (orderId) referenceHref = `/job-work/${orderId}`;
    } else if (m.referenceType === "JOB_WORK_ORDER" && m.referenceId) {
      referenceHref = `/job-work/${m.referenceId.toString()}`;
    }

    return {
      _id: m._id.toString(),
      itemType: m.itemType,
      stockBucket: bucket,
      productStyleId: sid,
      productVariantId: m.productVariantId?.toString(),
      styleCode: style?.styleCode ?? "",
      productName: style?.name ?? "Shirt Style",
      color: m.color ?? "",
      size: m.size ?? "",
      skuLabel: m.skuLabel,
      movementType: m.movementType,
      movementLabel: getMovementLabel(m.movementType, bucket, m.notes || ""),
      quantityDelta: m.quantityDelta,
      balanceAfter: m.balanceAfter,
      unit: m.unit,
      ...(options.canViewCost
        ? {
            unitCostPaise: m.unitCostPaise,
            totalValuePaise: m.totalValuePaise,
          }
        : {}),
      referenceType: m.referenceType,
      referenceId: m.referenceId?.toString(),
      referenceNumber: m.referenceNumber || "",
      referenceHref,
      notes: m.notes || "",
      createdByName: m.createdByName,
      createdAt: m.createdAt.toISOString(),
    };
  });

  let openingStockQty = 0;
  let productionReceiptsQty = 0;
  let salesOutQty = 0;
  let salesReturnsQty = 0;
  let damagedDefectiveQty = 0;
  let manualAdjustmentsNetQty = 0;

  for (const row of summaryAgg) {
    const mv = row._id.movementType;
    const bkt = row._id.stockBucket || "SELLABLE";
    if (mv === "OPENING_STOCK" && bkt === "SELLABLE") {
      openingStockQty += row.qtySum;
    } else if (mv === "JOB_RECEIVE" && bkt === "SELLABLE") {
      productionReceiptsQty += row.qtySum;
    } else if (mv === "SALE_OUT" && bkt === "SELLABLE") {
      salesOutQty += Math.abs(row.qtySum);
    } else if (mv === "SALES_RETURN" && bkt === "SELLABLE") {
      salesReturnsQty += row.qtySum;
    } else if (mv === "JOB_DEFECTIVE" || bkt === "DEFECTIVE") {
      damagedDefectiveQty += row.qtySum;
    } else if (
      (mv === "ADJUSTMENT_IN" || mv === "ADJUSTMENT_OUT") &&
      bkt === "SELLABLE"
    ) {
      manualAdjustmentsNetQty += row.qtySum;
    }
  }

  return {
    movements,
    summary: {
      openingStockQty,
      productionReceiptsQty,
      salesOutQty,
      salesReturnsQty,
      damagedDefectiveQty,
      manualAdjustmentsNetQty,
      currentSellableBalance: balanceAgg[0]?.sellable ?? 0,
      currentDefectiveBalance: balanceAgg[0]?.defective ?? 0,
    },
  };
}

export async function getProductInventoryDetail(
  productId: string,
  canViewCost: boolean
): Promise<{
  product: InventoryProductDTO;
  movements: FinishedMovementDTO[];
  movementSummary: FinishedMovementSummaryDTO;
} | null> {
  const styleExists = await ProductStyle.findOne({
    _id: productId,
    isDeleted: false,
  })
    .select("_id")
    .lean();
  if (!styleExists) return null;

  const [overview, mvData] = await Promise.all([
    getFinishedGoodsInventoryOverview({
      productStyleId: productId,
      includeInactive: true,
      canViewCost,
    }),
    listFinishedGoodsMovements({
      productStyleId: productId,
      limit: 150,
      canViewCost,
    }),
  ]);

  const product = overview.products[0];
  if (!product) return null;

  return {
    product,
    movements: mvData.movements,
    movementSummary: mvData.summary,
  };
}

export async function adjustFinishedGoodsStock(params: {
  input: {
    productVariantId: string;
    adjustmentAction: FinishedAdjustmentAction;
    quantity: number;
    reason: string;
  };
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<{
  variant: {
    _id: string;
    sku: string;
    color: string;
    size: string;
    currentStock: number;
    defectiveStock: number;
    minStockLevel: number;
  };
}> {
  const { input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const qty = Math.trunc(input.quantity);
  const cleanReason = input.reason.trim();

  const beforeVariant = await ProductVariant.findOne({
    _id: input.productVariantId,
    isDeleted: false,
  }).session(session);
  if (!beforeVariant) {
    throw new ApiError(404, "Product variant not found");
  }

  const prevSellable = beforeVariant.currentStock || 0;
  const prevDefective = beforeVariant.defectiveStock ?? 0;

  let updatedVariant = beforeVariant;

  if (input.adjustmentAction === "INCREASE_SELLABLE") {
    const res = await ProductVariant.findOneAndUpdate(
      { _id: beforeVariant._id, isDeleted: false },
      { $inc: { currentStock: qty }, $set: { updatedBy: actorId } },
      { returnDocument: "after", session }
    );
    if (!res) throw new ApiError(404, "Product variant not found");
    updatedVariant = res;
    const refNo = await getNextSequence("STOCK_ADJUSTMENT", "ADJ", session, 4);

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_IN",
          quantityDelta: qty,
          balanceAfter: res.currentStock,
          unit: "PIECE",
          unitCostPaise: res.costPricePaise || 0,
          totalValuePaise: qty * (res.costPricePaise || 0),
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Stock added manually: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  } else if (input.adjustmentAction === "DECREASE_SELLABLE") {
    const res = await ProductVariant.findOneAndUpdate(
      {
        _id: beforeVariant._id,
        isDeleted: false,
        currentStock: { $gte: qty },
      },
      { $inc: { currentStock: -qty }, $set: { updatedBy: actorId } },
      { returnDocument: "after", session }
    );
    if (!res) {
      throw new ApiError(
        400,
        `Cannot reduce ${qty} pcs from ${beforeVariant.sku}: only ${prevSellable} sellable pcs available (negative stock is not permitted)`
      );
    }
    updatedVariant = res;
    const refNo = await getNextSequence("STOCK_ADJUSTMENT", "ADJ", session, 4);

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_OUT",
          quantityDelta: -qty,
          balanceAfter: res.currentStock,
          unit: "PIECE",
          unitCostPaise: res.costPricePaise || 0,
          totalValuePaise: -qty * (res.costPricePaise || 0),
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Stock deducted manually: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  } else if (input.adjustmentAction === "MARK_DAMAGED") {
    const res = await ProductVariant.findOneAndUpdate(
      {
        _id: beforeVariant._id,
        isDeleted: false,
        currentStock: { $gte: qty },
      },
      {
        $inc: { currentStock: -qty, defectiveStock: qty },
        $set: { updatedBy: actorId },
      },
      { returnDocument: "after", session }
    );
    if (!res) {
      throw new ApiError(
        400,
        `Cannot mark ${qty} pcs as damaged on ${beforeVariant.sku}: only ${prevSellable} sellable pcs available (negative stock is not permitted)`
      );
    }
    updatedVariant = res;
    const refNo = await getNextSequence(
      "STOCK_ADJUSTMENT_DAMAGED",
      "DMG",
      session,
      4
    );

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_OUT",
          quantityDelta: -qty,
          balanceAfter: res.currentStock,
          unit: "PIECE",
          unitCostPaise: res.costPricePaise || 0,
          totalValuePaise: -qty * (res.costPricePaise || 0),
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Damaged stock moved out of sellable: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "DEFECTIVE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_IN",
          quantityDelta: qty,
          balanceAfter: res.defectiveStock,
          unit: "PIECE",
          unitCostPaise: 0,
          totalValuePaise: 0,
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Damaged stock logged in defective bucket: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  } else if (input.adjustmentAction === "WRITE_OFF_DEFECTIVE") {
    const res = await ProductVariant.findOneAndUpdate(
      {
        _id: beforeVariant._id,
        isDeleted: false,
        defectiveStock: { $gte: qty },
      },
      { $inc: { defectiveStock: -qty }, $set: { updatedBy: actorId } },
      { returnDocument: "after", session }
    );
    if (!res) {
      throw new ApiError(
        400,
        `Cannot write off ${qty} defective pcs on ${beforeVariant.sku}: only ${prevDefective} defective pcs available`
      );
    }
    updatedVariant = res;
    const refNo = await getNextSequence(
      "STOCK_ADJUSTMENT_WRITEOFF",
      "WOF",
      session,
      4
    );

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "DEFECTIVE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_OUT",
          quantityDelta: -qty,
          balanceAfter: res.defectiveStock,
          unit: "PIECE",
          unitCostPaise: 0,
          totalValuePaise: 0,
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Defective write-off / scrap: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  } else if (input.adjustmentAction === "RESTORE_DEFECTIVE") {
    const res = await ProductVariant.findOneAndUpdate(
      {
        _id: beforeVariant._id,
        isDeleted: false,
        defectiveStock: { $gte: qty },
      },
      {
        $inc: { defectiveStock: -qty, currentStock: qty },
        $set: { updatedBy: actorId },
      },
      { returnDocument: "after", session }
    );
    if (!res) {
      throw new ApiError(
        400,
        `Cannot restore ${qty} pcs on ${beforeVariant.sku}: only ${prevDefective} defective pcs available`
      );
    }
    updatedVariant = res;
    const refNo = await getNextSequence(
      "STOCK_ADJUSTMENT_RESTORE",
      "RST",
      session,
      4
    );

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "DEFECTIVE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_OUT",
          quantityDelta: -qty,
          balanceAfter: res.defectiveStock,
          unit: "PIECE",
          unitCostPaise: 0,
          totalValuePaise: 0,
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Restored out of defective bucket: ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: res.productStyleId,
          productVariantId: res._id,
          color: res.color,
          size: res.size,
          skuLabel: res.sku,
          movementType: "ADJUSTMENT_IN",
          quantityDelta: qty,
          balanceAfter: res.currentStock,
          unit: "PIECE",
          unitCostPaise: res.costPricePaise || 0,
          totalValuePaise: qty * (res.costPricePaise || 0),
          referenceType: "STOCK_ADJUSTMENT",
          referenceNumber: refNo,
          notes: `Restored to sellable after repair/re-check: ${cleanReason}`,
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
      action: "FINISHED_GOOD_STOCK_ADJUSTED",
      entityType: "PRODUCT_VARIANT",
      entityId: updatedVariant._id.toString(),
      entityLabel: updatedVariant.sku,
      summary: `Adjusted ${updatedVariant.sku} (${updatedVariant.color} • ${updatedVariant.size}) via ${input.adjustmentAction} (${qty} pcs): ${cleanReason}`,
      beforeSnapshot: {
        currentStock: prevSellable,
        defectiveStock: prevDefective,
        valuationAtCost: formatPaiseINR(
          prevSellable * (updatedVariant.costPricePaise || 0)
        ),
      },
      afterSnapshot: {
        currentStock: updatedVariant.currentStock,
        defectiveStock: updatedVariant.defectiveStock,
      },
      metadata: {
        productStyleId: updatedVariant.productStyleId.toString(),
        adjustmentAction: input.adjustmentAction,
        quantity: qty,
        reason: cleanReason,
      },
    },
    session
  );

  return {
    variant: {
      _id: updatedVariant._id.toString(),
      sku: updatedVariant.sku,
      color: updatedVariant.color,
      size: updatedVariant.size,
      currentStock: updatedVariant.currentStock,
      defectiveStock: updatedVariant.defectiveStock ?? 0,
      minStockLevel: updatedVariant.minStockLevel ?? 10,
    },
  };
}

export async function updateVariantMinStockLevel(params: {
  variantId: string;
  minStockLevel: number;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}) {
  const actorId = new Types.ObjectId(params.actor.id);
  const existing = await ProductVariant.findOne({
    _id: params.variantId,
    isDeleted: false,
  }).session(params.session);
  if (!existing) {
    throw new ApiError(404, "Product variant not found");
  }

  const prevMin = existing.minStockLevel ?? 10;
  existing.minStockLevel = Math.trunc(params.minStockLevel);
  existing.updatedBy = actorId;
  await existing.save({ session: params.session });

  await recordAuditLog(
    {
      actor: params.actor,
      action: "VARIANT_MIN_STOCK_UPDATED",
      entityType: "PRODUCT_VARIANT",
      entityId: existing._id.toString(),
      entityLabel: existing.sku,
      summary: `Updated minimum stock level for ${existing.sku} (${existing.color} • ${existing.size}) from ${prevMin} to ${existing.minStockLevel} pcs`,
      beforeSnapshot: { minStockLevel: prevMin },
      afterSnapshot: { minStockLevel: existing.minStockLevel },
    },
    params.session
  );

  return {
    _id: existing._id.toString(),
    sku: existing.sku,
    minStockLevel: existing.minStockLevel,
    stockStatus: resolveStockStatus(
      existing.currentStock || 0,
      existing.minStockLevel
    ),
  };
}
