import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatPaiseINR, round2, rupeesToPaise } from "@/lib/format";
import { escapeRegex, parseDateRangeFilter } from "@/lib/validation/common";
import { calculateFabricPurchaseSummaryPaise } from "@/lib/domain/product-pricing";
import { RawMaterial, type IRawMaterial } from "@/models/RawMaterial";
import { Supplier } from "@/models/Supplier";
import { FabricPurchase, type IFabricPurchase } from "@/models/FabricPurchase";
import { SupplierPayment } from "@/models/SupplierPayment";
import {
  SupplierLedgerEntry,
  type SupplierLedgerEntryType,
  type SupplierLedgerRefType,
} from "@/models/SupplierLedgerEntry";
import { StockMovement } from "@/models/StockMovement";
import { getShopSettings } from "@/models/ShopSettings";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";

export interface FabricPurchaseItemDTO {
  rawMaterialId: string;
  code: string;
  materialName: string;
  color: string;
  unit: string;
  hsnCode: string;
  quantity: number;
  ratePerUnitPaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  igstAmountPaise: number;
  lineTotalPaise: number;
}

export interface FabricPurchaseDTO {
  _id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNo: string;
  purchaseDate: string;
  isInterState: boolean;
  items: FabricPurchaseItemDTO[];
  subtotalTaxablePaise: number;
  discountPaise: number;
  otherChargesPaise: number;
  otherChargesLabel: string;
  totalGstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  paidAmountPaise: number;
  paymentMode: string;
  balancePayablePaise: number;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED";
  status: "POSTED" | "CANCELLED";
  notes: string;
  createdByName: string;
  createdAt: string;
}

export function serializeFabricPurchase(doc: IFabricPurchase): FabricPurchaseDTO {
  let paymentStatus: FabricPurchaseDTO["paymentStatus"] = "UNPAID";
  if (doc.status === "CANCELLED") {
    paymentStatus = "CANCELLED";
  } else if (doc.balancePayablePaise <= 0) {
    paymentStatus = "PAID";
  } else if (doc.paidAmountPaise > 0) {
    paymentStatus = "PARTIAL";
  }

  return {
    _id: doc._id.toString(),
    purchaseNumber: doc.purchaseNumber,
    supplierId: doc.supplierId.toString(),
    supplierName: doc.supplierName,
    supplierInvoiceNo: doc.supplierInvoiceNo || "",
    purchaseDate: doc.purchaseDate.toISOString(),
    isInterState: doc.isInterState,
    items: doc.items.map((it) => ({
      rawMaterialId: it.rawMaterialId.toString(),
      code: it.code,
      materialName: it.materialName,
      color: it.color || "",
      unit: it.unit,
      hsnCode: it.hsnCode,
      quantity: it.quantity,
      ratePerUnitPaise: it.ratePerUnitPaise,
      gstRate: it.gstRate,
      taxableAmountPaise: it.taxableAmountPaise,
      cgstAmountPaise: it.cgstAmountPaise,
      sgstAmountPaise: it.sgstAmountPaise,
      igstAmountPaise: it.igstAmountPaise,
      lineTotalPaise: it.lineTotalPaise,
    })),
    subtotalTaxablePaise: doc.subtotalTaxablePaise,
    discountPaise: doc.discountPaise || 0,
    otherChargesPaise: doc.otherChargesPaise || 0,
    otherChargesLabel: doc.otherChargesLabel || "",
    totalGstPaise: doc.totalGstPaise,
    roundOffPaise: doc.roundOffPaise,
    grandTotalPaise: doc.grandTotalPaise,
    paidAmountPaise: doc.paidAmountPaise,
    paymentMode: doc.paymentMode,
    balancePayablePaise: doc.balancePayablePaise,
    paymentStatus,
    status: doc.status,
    notes: doc.notes || "",
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

export interface ListFabricPurchasesOptions {
  supplierId?: string | null;
  rawMaterialId?: string | null;
  paymentStatus?: string | null;
  search?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
}

export async function listFabricPurchases(
  options: ListFabricPurchasesOptions = {}
): Promise<FabricPurchaseDTO[]> {
  const filter: Record<string, unknown> = {};

  if (options.supplierId && options.supplierId !== "ALL") {
    filter.supplierId = new Types.ObjectId(options.supplierId);
  }
  if (options.rawMaterialId && options.rawMaterialId !== "ALL") {
    filter["items.rawMaterialId"] = new Types.ObjectId(options.rawMaterialId);
  }

  const dateRange = parseDateRangeFilter(options.from, options.to);
  if (dateRange) {
    filter.purchaseDate = dateRange;
  }

  if (options.paymentStatus && options.paymentStatus !== "ALL") {
    if (options.paymentStatus === "PAID") {
      filter.status = "POSTED";
      filter.balancePayablePaise = 0;
    } else if (options.paymentStatus === "PARTIAL") {
      filter.status = "POSTED";
      filter.paidAmountPaise = { $gt: 0 };
      filter.balancePayablePaise = { $gt: 0 };
    } else if (options.paymentStatus === "UNPAID") {
      filter.status = "POSTED";
      filter.paidAmountPaise = 0;
      filter.balancePayablePaise = { $gt: 0 };
    } else if (options.paymentStatus === "CANCELLED") {
      filter.status = "CANCELLED";
    }
  }

  if (options.search && options.search.trim()) {
    const safeRegex = new RegExp(escapeRegex(options.search.trim()), "i");
    filter.$or = [
      { purchaseNumber: safeRegex },
      { supplierInvoiceNo: safeRegex },
      { supplierName: safeRegex },
      { notes: safeRegex },
      { "items.materialName": safeRegex },
      { "items.code": safeRegex },
      { "items.color": safeRegex },
    ];
  }

  const limit = Math.min(Math.max(options.limit ?? 150, 1), 300);

  const docs = await FabricPurchase.find(filter)
    .sort({ purchaseDate: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  return docs.map((d) => serializeFabricPurchase(d as IFabricPurchase));
}

export async function getFabricPurchaseById(
  id: string
): Promise<FabricPurchaseDTO> {
  const doc = await FabricPurchase.findById(id).lean();
  if (!doc) {
    throw new ApiError(404, "Fabric purchase bill not found");
  }
  return serializeFabricPurchase(doc as IFabricPurchase);
}

export interface CreateFabricPurchaseInput {
  supplierId: string;
  supplierInvoiceNo: string;
  purchaseDate: string;
  discount: number;
  otherCharges: number;
  otherChargesLabel: string;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CREDIT" | "CHEQUE";
  paymentReferenceNo: string;
  paidAmount: number;
  notes: string;
  items: Array<{
    rawMaterialId: string;
    quantity: number;
    ratePerUnit: number;
    gstRate?: number;
  }>;
}

export async function createFabricPurchase(params: {
  actor: { id: string; username: string; name: string; role: string };
  input: CreateFabricPurchaseInput;
  session: ClientSession;
}): Promise<FabricPurchaseDTO> {
  const { actor, input, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const settings = await getShopSettings();

  const supplier = await Supplier.findOne({
    _id: input.supplierId,
    isDeleted: false,
  }).session(session);
  if (!supplier || !supplier.isActive) {
    throw new ApiError(404, "Active supplier not found");
  }

  const purchaseDate = new Date(input.purchaseDate);
  if (Number.isNaN(purchaseDate.getTime())) {
    throw new ApiError(400, "Invalid purchase date");
  }

  const isInterState =
    Boolean(supplier.stateCode) &&
    Boolean(settings.stateCode) &&
    supplier.stateCode !== settings.stateCode;

  // Load and deduplicate lookup of materials so multi-line purchases remain consistent
  const materialDocs = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof RawMaterial.findOne>>>
  >();

  for (const item of input.items) {
    if (!materialDocs.has(item.rawMaterialId)) {
      const material = await RawMaterial.findOne({
        _id: item.rawMaterialId,
        isDeleted: false,
      }).session(session);
      if (!material || !material.isActive) {
        throw new ApiError(404, "Active raw material not found");
      }
      materialDocs.set(item.rawMaterialId, material);
    }
  }

  const summaryInputItems = input.items.map((item) => {
    const material = materialDocs.get(item.rawMaterialId)!;
    const gstRate = item.gstRate ?? material.gstRate ?? 5;
    return {
      quantity: round2(item.quantity),
      ratePerUnitPaise: rupeesToPaise(item.ratePerUnit),
      gstRate,
    };
  });

  const discountPaise = rupeesToPaise(input.discount ?? 0);
  const otherChargesPaise = rupeesToPaise(input.otherCharges ?? 0);

  const summary = calculateFabricPurchaseSummaryPaise({
    items: summaryInputItems,
    discountPaise,
    otherChargesPaise,
    isInterState,
  });

  const paidAmountPaise = rupeesToPaise(input.paidAmount ?? 0);
  if (paidAmountPaise > summary.grandTotalPaise) {
    throw new ApiError(
      400,
      `Amount paid (${formatPaiseINR(paidAmountPaise)}) cannot exceed purchase grand total (${formatPaiseINR(summary.grandTotalPaise)})`
    );
  }
  if (paidAmountPaise > 0 && input.paymentMode === "CREDIT") {
    throw new ApiError(
      400,
      "Select Cash, UPI, Bank Transfer, or Cheque when recording an immediate payment"
    );
  }

  const balancePayablePaise = summary.grandTotalPaise - paidAmountPaise;
  const purchaseNumber = await getNextSequence(
    "FABRIC_PURCHASE",
    settings.purchasePrefix || "PUR",
    session
  );

  // Compute updated stock balances sequentially & persist each material once
  const resolvedItems: Array<{
    rawMaterialId: Types.ObjectId;
    code: string;
    materialName: string;
    color: string;
    unit: IRawMaterial["unit"];
    hsnCode: string;
    quantity: number;
    ratePerUnitPaise: number;
    gstRate: number;
    taxableAmountPaise: number;
    cgstAmountPaise: number;
    sgstAmountPaise: number;
    igstAmountPaise: number;
    lineTotalPaise: number;
    landedUnitCostPaise: number;
    landedCostTotalPaise: number;
    newStock: number;
  }> = [];

  for (let i = 0; i < input.items.length; i++) {
    const rawItem = input.items[i];
    const summaryInput = summaryInputItems[i];
    const lineCalc = summary.lines[i];
    const material = materialDocs.get(rawItem.rawMaterialId)!;

    const prevStock = round2(material.currentStock);
    const addedQty = summaryInput.quantity;
    const newStock = round2(prevStock + addedQty);
    const prevValuePaise = prevStock * (material.avgCostPerUnitPaise || 0);
    const addedLandedPaise = lineCalc.landedCostTotalPaise;
    const newAvgCostPaise =
      newStock > 0
        ? Math.round((prevValuePaise + addedLandedPaise) / newStock)
        : lineCalc.landedUnitCostPaise;

    material.currentStock = newStock;
    material.avgCostPerUnitPaise = newAvgCostPaise;
    material.lastPurchaseRatePaise = summaryInput.ratePerUnitPaise;
    material.updatedBy = actorId;

    resolvedItems.push({
      rawMaterialId: material._id,
      code: material.code,
      materialName: material.name,
      color: material.color,
      unit: material.unit,
      hsnCode: material.hsnCode,
      quantity: addedQty,
      ratePerUnitPaise: summaryInput.ratePerUnitPaise,
      gstRate: summaryInput.gstRate,
      taxableAmountPaise: lineCalc.taxableAmountPaise,
      cgstAmountPaise: lineCalc.cgstAmountPaise,
      sgstAmountPaise: lineCalc.sgstAmountPaise,
      igstAmountPaise: lineCalc.igstAmountPaise,
      lineTotalPaise: lineCalc.lineTotalPaise,
      landedUnitCostPaise: lineCalc.landedUnitCostPaise,
      landedCostTotalPaise: lineCalc.landedCostTotalPaise,
      newStock,
    });
  }

  for (const material of materialDocs.values()) {
    await material.save({ session });
  }

  const [created] = await FabricPurchase.create(
    [
      {
        purchaseNumber,
        supplierId: supplier._id,
        supplierName: supplier.name,
        supplierInvoiceNo: input.supplierInvoiceNo,
        purchaseDate,
        isInterState,
        items: resolvedItems.map((it) => ({
          rawMaterialId: it.rawMaterialId,
          code: it.code,
          materialName: it.materialName,
          color: it.color,
          unit: it.unit,
          hsnCode: it.hsnCode,
          quantity: it.quantity,
          ratePerUnitPaise: it.ratePerUnitPaise,
          gstRate: it.gstRate,
          taxableAmountPaise: it.taxableAmountPaise,
          cgstAmountPaise: it.cgstAmountPaise,
          sgstAmountPaise: it.sgstAmountPaise,
          igstAmountPaise: it.igstAmountPaise,
          lineTotalPaise: it.lineTotalPaise,
        })),
        subtotalTaxablePaise: summary.subtotalTaxablePaise,
        discountPaise: summary.discountPaise,
        otherChargesPaise: summary.otherChargesPaise,
        otherChargesLabel: input.otherChargesLabel,
        totalGstPaise: summary.totalGstPaise,
        roundOffPaise: summary.roundOffPaise,
        grandTotalPaise: summary.grandTotalPaise,
        paidAmountPaise,
        paymentMode: input.paymentMode,
        balancePayablePaise,
        status: "POSTED",
        notes: input.notes,
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  await StockMovement.create(
    resolvedItems.map((it) => ({
      itemType: "RAW_MATERIAL" as const,
      rawMaterialId: it.rawMaterialId,
      color: it.color,
      skuLabel: `${it.code} (${it.materialName})`,
      movementType: "PURCHASE_IN" as const,
      quantityDelta: it.quantity,
      balanceAfter: it.newStock,
      unit: it.unit,
      unitCostPaise: it.landedUnitCostPaise,
      totalValuePaise: it.landedCostTotalPaise,
      referenceType: "FABRIC_PURCHASE" as const,
      referenceId: created._id,
      referenceNumber: purchaseNumber,
      notes: `Purchased from ${supplier.name}${
        input.supplierInvoiceNo ? ` (Bill: ${input.supplierInvoiceNo})` : ""
      }`,
      createdBy: actorId,
      createdByName: actor.name,
    })),
    { session, ordered: true }
  );

  const runningAfterPurchase =
    supplier.outstandingPayablePaise + summary.grandTotalPaise;
  const runningAfterPayment = runningAfterPurchase - paidAmountPaise;

  const ledgerEntries: Array<{
    supplierId: Types.ObjectId;
    entryDate: Date;
    entryType: SupplierLedgerEntryType;
    creditPaise: number;
    debitPaise: number;
    runningBalancePaise: number;
    paymentMode: string;
    referenceType: SupplierLedgerRefType;
    referenceId: Types.ObjectId;
    referenceNumber: string;
    description: string;
    createdBy: Types.ObjectId;
  }> = [
    {
      supplierId: supplier._id,
      entryDate: purchaseDate,
      entryType: "FABRIC_PURCHASE",
      creditPaise: summary.grandTotalPaise,
      debitPaise: 0,
      runningBalancePaise: runningAfterPurchase,
      paymentMode: input.paymentMode,
      referenceType: "FABRIC_PURCHASE",
      referenceId: created._id,
      referenceNumber: purchaseNumber,
      description: `Fabric purchase ${purchaseNumber}${
        input.supplierInvoiceNo ? ` (Bill #${input.supplierInvoiceNo})` : ""
      } — ${resolvedItems.length} item${resolvedItems.length > 1 ? "s" : ""}`,
      createdBy: actorId,
    },
  ];

  // Record immediate payment as a single linked SupplierPayment + SupplierLedgerEntry
  // to avoid double-counting between purchase-time and separate payments
  if (paidAmountPaise > 0) {
    const paymentMode =
      input.paymentMode === "CREDIT" ? "CASH" : input.paymentMode;
    const paymentNumber = await getNextSequence(
      "SUPPLIER_PAYMENT",
      settings.paymentPrefix || "PAY",
      session
    );

    const [paymentDoc] = await SupplierPayment.create(
      [
        {
          paymentNumber,
          supplierId: supplier._id,
          supplierName: supplier.name,
          paymentDate: purchaseDate,
          amountPaise: paidAmountPaise,
          paymentMode,
          referenceNo: input.paymentReferenceNo,
          allocations: [
            {
              fabricPurchaseId: created._id,
              purchaseNumber,
              allocatedPaise: paidAmountPaise,
            },
          ],
          unallocatedPaise: 0,
          isAtPurchase: true,
          status: "POSTED",
          notes: `Payment made with purchase ${purchaseNumber}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );

    ledgerEntries.push({
      supplierId: supplier._id,
      entryDate: purchaseDate,
      entryType: "SUPPLIER_PAYMENT",
      creditPaise: 0,
      debitPaise: paidAmountPaise,
      runningBalancePaise: runningAfterPayment,
      paymentMode,
      referenceType: "PAYMENT_OUT",
      referenceId: paymentDoc._id,
      referenceNumber: paymentNumber,
      description: `Paid against ${purchaseNumber} (${paymentMode.replaceAll("_", " ")})`,
      createdBy: actorId,
    });
  }

  await SupplierLedgerEntry.create(ledgerEntries, {
    session,
    ordered: true,
  });

  supplier.totalBilledPaise += summary.grandTotalPaise;
  supplier.totalPaidPaise += paidAmountPaise;
  supplier.outstandingPayablePaise =
    supplier.openingBalancePaise +
    supplier.totalBilledPaise -
    supplier.totalPaidPaise;
  supplier.updatedBy = actorId;
  await supplier.save({ session });

  await recordAuditLog(
    {
      actor,
      action: "FABRIC_PURCHASE_CREATED",
      entityType: "FABRIC_PURCHASE",
      entityId: created._id.toString(),
      entityLabel: purchaseNumber,
      summary: `Recorded fabric purchase ${purchaseNumber} from ${supplier.name} for ${formatPaiseINR(summary.grandTotalPaise)}`,
      metadata: {
        supplierId: supplier._id.toString(),
        discountPaise: summary.discountPaise,
        otherChargesPaise: summary.otherChargesPaise,
        grandTotalPaise: summary.grandTotalPaise,
        paidAmountPaise,
        balancePayablePaise,
      },
    },
    session
  );

  return serializeFabricPurchase(created as IFabricPurchase);
}
