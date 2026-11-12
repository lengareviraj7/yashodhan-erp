import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatPaiseINR, rupeesToPaise } from "@/lib/format";
import { parseDateRangeFilter } from "@/lib/validation/common";
import { Supplier, type ISupplier, type SupplierPartyType } from "@/models/Supplier";
import { FabricPurchase, type IFabricPurchase } from "@/models/FabricPurchase";
import {
  ProductionReceipt,
  type IProductionReceipt,
} from "@/models/ProductionReceipt";
import { JobWorkOrder } from "@/models/JobWorkOrder";
import {
  SupplierPayment,
  type ISupplierPayment,
} from "@/models/SupplierPayment";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { getShopSettings } from "@/models/ShopSettings";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";
import {
  serializeFabricPurchase,
  type FabricPurchaseDTO,
} from "@/services/purchase.service";
import {
  serializeProductionReceipt,
  type ProductionReceiptDTO,
} from "@/services/job-work.service";

export interface SupplierDTO {
  _id: string;
  name: string;
  partyType: SupplierPartyType;
  contactPerson: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  gstin: string;
  stateCode: string;
  defaultStitchingRatePaise: number;
  openingBalancePaise: number;
  totalBilledPaise: number;
  totalPaidPaise: number;
  outstandingPayablePaise: number;
  notes: string;
  isActive: boolean;
  createdAt?: string;
}

export interface SupplierPaymentDTO {
  _id: string;
  paymentNumber: string;
  supplierId: string;
  supplierName: string;
  paymentDate: string;
  amountPaise: number;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
  referenceNo: string;
  allocations: Array<{
    fabricPurchaseId: string;
    purchaseNumber: string;
    allocatedPaise: number;
  }>;
  productionAllocations: Array<{
    productionReceiptId: string;
    receiptNumber: string;
    allocatedPaise: number;
  }>;
  unallocatedPaise: number;
  isAtPurchase: boolean;
  status: "POSTED" | "REVERSED";
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface SupplierLedgerEntryDTO {
  _id: string;
  supplierId: string;
  entryDate: string;
  entryType: string;
  creditPaise: number;
  debitPaise: number;
  runningBalancePaise: number;
  paymentMode?: string;
  referenceType: string;
  referenceId: string;
  referenceNumber: string;
  description: string;
  createdAt: string;
}

export function serializeSupplier(s: ISupplier): SupplierDTO {
  return {
    _id: s._id.toString(),
    name: s.name,
    partyType: s.partyType,
    contactPerson: s.contactPerson || "",
    phone: s.phone || "",
    email: s.email || "",
    city: s.city || "",
    address: s.address || "",
    gstin: s.gstin || "",
    stateCode: s.stateCode || "27",
    defaultStitchingRatePaise: s.defaultStitchingRatePaise || 0,
    openingBalancePaise: s.openingBalancePaise || 0,
    totalBilledPaise: s.totalBilledPaise || 0,
    totalPaidPaise: s.totalPaidPaise || 0,
    outstandingPayablePaise: s.outstandingPayablePaise || 0,
    notes: s.notes || "",
    isActive: s.isActive,
    createdAt: s.createdAt?.toISOString(),
  };
}

export function serializeSupplierPayment(
  doc: ISupplierPayment
): SupplierPaymentDTO {
  return {
    _id: doc._id.toString(),
    paymentNumber: doc.paymentNumber,
    supplierId: doc.supplierId.toString(),
    supplierName: doc.supplierName,
    paymentDate: doc.paymentDate.toISOString(),
    amountPaise: doc.amountPaise,
    paymentMode: doc.paymentMode,
    referenceNo: doc.referenceNo || "",
    allocations: (doc.allocations ?? []).map((a) => ({
      fabricPurchaseId: a.fabricPurchaseId.toString(),
      purchaseNumber: a.purchaseNumber,
      allocatedPaise: a.allocatedPaise,
    })),
    productionAllocations: (doc.productionAllocations ?? []).map((a) => ({
      productionReceiptId: a.productionReceiptId.toString(),
      receiptNumber: a.receiptNumber,
      allocatedPaise: a.allocatedPaise,
    })),
    unallocatedPaise: doc.unallocatedPaise || 0,
    isAtPurchase: Boolean(doc.isAtPurchase),
    status: doc.status,
    notes: doc.notes || "",
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function getSupplierDetail(
  id: string,
  options: { from?: string | null; to?: string | null; entryType?: string | null } = {}
): Promise<{
  supplier: SupplierDTO;
  openPurchases: FabricPurchaseDTO[];
  openReceipts: ProductionReceiptDTO[];
  purchases: FabricPurchaseDTO[];
  productionReceipts: ProductionReceiptDTO[];
  jobWorkSummary: {
    totalOrders: number;
    completedOrders: number;
    totalWorkCompletedPieces: number;
    totalDefectivePieces: number;
    totalStitchingChargesPaise: number;
  };
  payments: SupplierPaymentDTO[];
  ledgerEntries: SupplierLedgerEntryDTO[];
}> {
  const supplierDoc = await Supplier.findOne({
    _id: id,
    isDeleted: false,
  }).lean();
  if (!supplierDoc) {
    throw new ApiError(404, "Supplier not found");
  }

  const supplierObjId = new Types.ObjectId(id);
  const dateRange = parseDateRangeFilter(options.from, options.to);

  const purchaseFilter: Record<string, unknown> = { supplierId: supplierObjId };
  if (dateRange) purchaseFilter.purchaseDate = dateRange;

  const receiptFilter: Record<string, unknown> = {
    jobWorkerId: supplierObjId,
    status: "POSTED",
  };
  if (dateRange) receiptFilter.receiptDate = dateRange;

  const paymentFilter: Record<string, unknown> = { supplierId: supplierObjId };
  if (dateRange) paymentFilter.paymentDate = dateRange;

  const ledgerFilter: Record<string, unknown> = { supplierId: supplierObjId };
  if (dateRange) ledgerFilter.entryDate = dateRange;
  if (options.entryType && options.entryType !== "ALL") {
    ledgerFilter.entryType = options.entryType;
  }

  const [
    openPurchaseDocs,
    openReceiptDocs,
    purchaseDocs,
    receiptDocs,
    allWorkerOrders,
    allWorkerReceipts,
    paymentDocs,
    ledgerDocs,
  ] = await Promise.all([
    FabricPurchase.find({
      supplierId: supplierObjId,
      status: "POSTED",
      balancePayablePaise: { $gt: 0 },
    })
      .sort({ purchaseDate: 1, createdAt: 1, _id: 1 })
      .lean(),
    ProductionReceipt.find({
      jobWorkerId: supplierObjId,
      status: "POSTED",
      balancePayablePaise: { $gt: 0 },
    })
      .sort({ receiptDate: 1, createdAt: 1, _id: 1 })
      .lean(),
    FabricPurchase.find(purchaseFilter)
      .sort({ purchaseDate: -1, createdAt: -1 })
      .limit(150)
      .lean(),
    ProductionReceipt.find(receiptFilter)
      .sort({ receiptDate: -1, createdAt: -1 })
      .limit(150)
      .lean(),
    JobWorkOrder.find({
      jobWorkerId: supplierObjId,
      status: { $ne: "CANCELLED" },
    })
      .select("status")
      .lean(),
    ProductionReceipt.find({
      jobWorkerId: supplierObjId,
      status: "POSTED",
    })
      .select("totalAcceptedPieces totalRejectedPieces stitchingChargePaise")
      .lean(),
    SupplierPayment.find(paymentFilter)
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(150)
      .lean(),
    SupplierLedgerEntry.find(ledgerFilter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(300)
      .lean(),
  ]);

  let totalWorkCompletedPieces = 0;
  let totalDefectivePieces = 0;
  let totalStitchingChargesPaise = 0;
  for (const r of allWorkerReceipts) {
    totalWorkCompletedPieces += r.totalAcceptedPieces || 0;
    totalDefectivePieces += r.totalRejectedPieces || 0;
    totalStitchingChargesPaise += r.stitchingChargePaise || 0;
  }

  return {
    supplier: serializeSupplier(supplierDoc as ISupplier),
    openPurchases: openPurchaseDocs.map((p) =>
      serializeFabricPurchase(p as IFabricPurchase)
    ),
    openReceipts: openReceiptDocs.map((r) =>
      serializeProductionReceipt(r as IProductionReceipt)
    ),
    purchases: purchaseDocs.map((p) =>
      serializeFabricPurchase(p as IFabricPurchase)
    ),
    productionReceipts: receiptDocs.map((r) =>
      serializeProductionReceipt(r as IProductionReceipt)
    ),
    jobWorkSummary: {
      totalOrders: allWorkerOrders.length,
      completedOrders: allWorkerOrders.filter((o) => o.status === "COMPLETED")
        .length,
      totalWorkCompletedPieces,
      totalDefectivePieces,
      totalStitchingChargesPaise,
    },
    payments: paymentDocs.map((p) =>
      serializeSupplierPayment(p as ISupplierPayment)
    ),
    ledgerEntries: ledgerDocs.map((entry) => ({
      _id: entry._id.toString(),
      supplierId: entry.supplierId.toString(),
      entryDate: entry.entryDate.toISOString(),
      entryType: entry.entryType,
      creditPaise: entry.creditPaise,
      debitPaise: entry.debitPaise,
      runningBalancePaise: entry.runningBalancePaise,
      paymentMode: entry.paymentMode,
      referenceType: entry.referenceType,
      referenceId: entry.referenceId.toString(),
      referenceNumber: entry.referenceNumber,
      description: entry.description,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

export interface RecordSupplierPaymentInput {
  paymentDate: string;
  amount: number;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
  referenceNo: string;
  notes: string;
  autoAllocateFifo?: boolean;
  allocations?: Array<{
    fabricPurchaseId: string;
    amount: number;
  }>;
  productionAllocations?: Array<{
    productionReceiptId: string;
    amount: number;
  }>;
}

export async function recordSeparateSupplierPayment(params: {
  supplierId: string;
  actor: { id: string; username: string; name: string; role: string };
  input: RecordSupplierPaymentInput;
  session: ClientSession;
}): Promise<{
  payment: SupplierPaymentDTO;
  supplier: SupplierDTO;
}> {
  const { supplierId, actor, input, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const settings = await getShopSettings();

  const supplier = await Supplier.findOne({
    _id: supplierId,
    isDeleted: false,
  }).session(session);
  if (!supplier) {
    throw new ApiError(404, "Supplier not found");
  }

  const paymentDate = new Date(input.paymentDate);
  if (Number.isNaN(paymentDate.getTime())) {
    throw new ApiError(400, "Invalid payment date");
  }

  const amountPaise = rupeesToPaise(input.amount);
  if (amountPaise <= 0) {
    throw new ApiError(400, "Payment amount must be greater than ₹0.00");
  }

  // Merge/normalize explicit bill allocations or allocate FIFO across open purchase + stitching bills
  const allocationMap = new Map<string, number>();
  const receiptAllocationMap = new Map<string, number>();

  const hasExplicitPurchaseAlloc =
    Boolean(input.allocations && input.allocations.length > 0);
  const hasExplicitReceiptAlloc = Boolean(
    input.productionAllocations && input.productionAllocations.length > 0
  );

  if (hasExplicitPurchaseAlloc || hasExplicitReceiptAlloc) {
    for (const row of input.allocations ?? []) {
      const allocPaise = rupeesToPaise(row.amount);
      if (allocPaise <= 0) continue;
      allocationMap.set(
        row.fabricPurchaseId,
        (allocationMap.get(row.fabricPurchaseId) ?? 0) + allocPaise
      );
    }
    for (const row of input.productionAllocations ?? []) {
      const allocPaise = rupeesToPaise(row.amount);
      if (allocPaise <= 0) continue;
      receiptAllocationMap.set(
        row.productionReceiptId,
        (receiptAllocationMap.get(row.productionReceiptId) ?? 0) + allocPaise
      );
    }
  } else if (input.autoAllocateFifo) {
    const [openBills, openReceipts] = await Promise.all([
      FabricPurchase.find({
        supplierId: supplier._id,
        status: "POSTED",
        balancePayablePaise: { $gt: 0 },
      })
        .sort({ purchaseDate: 1, createdAt: 1, _id: 1 })
        .session(session),
      ProductionReceipt.find({
        jobWorkerId: supplier._id,
        status: "POSTED",
        balancePayablePaise: { $gt: 0 },
      })
        .sort({ receiptDate: 1, createdAt: 1, _id: 1 })
        .session(session),
    ]);

    let remainingToAllocate = amountPaise;
    for (const bill of openBills) {
      if (remainingToAllocate <= 0) break;
      const take = Math.min(remainingToAllocate, bill.balancePayablePaise);
      if (take > 0) {
        allocationMap.set(bill._id.toString(), take);
        remainingToAllocate -= take;
      }
    }
    for (const rec of openReceipts) {
      if (remainingToAllocate <= 0) break;
      const due =
        typeof rec.balancePayablePaise === "number"
          ? rec.balancePayablePaise
          : Math.max(0, rec.totalPayablePaise - rec.paidAmountPaise);
      const take = Math.min(remainingToAllocate, due);
      if (take > 0) {
        receiptAllocationMap.set(rec._id.toString(), take);
        remainingToAllocate -= take;
      }
    }
  }

  let totalAllocatedPaise = 0;
  for (const val of allocationMap.values()) totalAllocatedPaise += val;
  for (const val of receiptAllocationMap.values()) totalAllocatedPaise += val;

  if (totalAllocatedPaise > amountPaise) {
    throw new ApiError(
      400,
      `Allocated bill total (${formatPaiseINR(totalAllocatedPaise)}) cannot exceed payment amount (${formatPaiseINR(amountPaise)})`
    );
  }

  const appliedAllocations: Array<{
    fabricPurchaseId: Types.ObjectId;
    purchaseNumber: string;
    allocatedPaise: number;
  }> = [];

  for (const [purId, allocPaise] of allocationMap.entries()) {
    const updatedBill = await FabricPurchase.findOneAndUpdate(
      {
        _id: purId,
        supplierId: supplier._id,
        status: "POSTED",
        balancePayablePaise: { $gte: allocPaise },
      },
      {
        $inc: {
          paidAmountPaise: allocPaise,
          balancePayablePaise: -allocPaise,
        },
      },
      { returnDocument: "after", session }
    );

    if (!updatedBill) {
      const existingBill = await FabricPurchase.findOne({
        _id: purId,
        supplierId: supplier._id,
      }).session(session);
      if (!existingBill) {
        throw new ApiError(
          404,
          "Selected purchase invoice does not belong to this supplier"
        );
      }
      if (existingBill.status !== "POSTED") {
        throw new ApiError(
          400,
          `Purchase invoice ${existingBill.purchaseNumber} is cancelled and cannot receive payments`
        );
      }
      throw new ApiError(
        400,
        `Allocation (${formatPaiseINR(allocPaise)}) exceeds remaining payable (${formatPaiseINR(existingBill.balancePayablePaise)}) on ${existingBill.purchaseNumber}`
      );
    }

    appliedAllocations.push({
      fabricPurchaseId: updatedBill._id,
      purchaseNumber: updatedBill.purchaseNumber,
      allocatedPaise: allocPaise,
    });
  }

  const appliedReceiptAllocations: Array<{
    productionReceiptId: Types.ObjectId;
    receiptNumber: string;
    allocatedPaise: number;
  }> = [];

  for (const [recId, allocPaise] of receiptAllocationMap.entries()) {
    const updatedRec = await ProductionReceipt.findOneAndUpdate(
      {
        _id: recId,
        jobWorkerId: supplier._id,
        status: "POSTED",
        balancePayablePaise: { $gte: allocPaise },
      },
      {
        $inc: {
          paidAmountPaise: allocPaise,
          balancePayablePaise: -allocPaise,
        },
      },
      { returnDocument: "after", session }
    );

    if (!updatedRec) {
      const existingRec = await ProductionReceipt.findOne({
        _id: recId,
        jobWorkerId: supplier._id,
      }).session(session);
      if (!existingRec) {
        throw new ApiError(
          404,
          "Selected production receipt does not belong to this job worker"
        );
      }
      if (existingRec.status !== "POSTED") {
        throw new ApiError(
          400,
          `Production receipt ${existingRec.receiptNumber} is cancelled`
        );
      }
      throw new ApiError(
        400,
        `Allocation (${formatPaiseINR(allocPaise)}) exceeds remaining stitching payable (${formatPaiseINR(existingRec.balancePayablePaise)}) on ${existingRec.receiptNumber}`
      );
    }

    appliedReceiptAllocations.push({
      productionReceiptId: updatedRec._id,
      receiptNumber: updatedRec.receiptNumber,
      allocatedPaise: allocPaise,
    });
  }

  const unallocatedPaise = amountPaise - totalAllocatedPaise;
  const paymentNumber = await getNextSequence(
    "SUPPLIER_PAYMENT",
    settings.paymentPrefix || "PAY",
    session
  );

  const [createdPayment] = await SupplierPayment.create(
    [
      {
        paymentNumber,
        supplierId: supplier._id,
        supplierName: supplier.name,
        paymentDate,
        amountPaise,
        paymentMode: input.paymentMode,
        referenceNo: input.referenceNo,
        allocations: appliedAllocations,
        productionAllocations: appliedReceiptAllocations,
        unallocatedPaise,
        isAtPurchase: false,
        status: "POSTED",
        notes: input.notes,
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  supplier.totalPaidPaise += amountPaise;
  supplier.outstandingPayablePaise =
    supplier.openingBalancePaise +
    supplier.totalBilledPaise -
    supplier.totalPaidPaise;
  supplier.updatedBy = actorId;
  await supplier.save({ session });

  const billRefs = [
    ...appliedAllocations.map((a) => a.purchaseNumber),
    ...appliedReceiptAllocations.map((a) => a.receiptNumber),
  ].join(", ");
  const modeLabel = input.paymentMode.replaceAll("_", " ");
  const refPart = input.referenceNo ? ` • Ref: ${input.referenceNo}` : "";
  const allocPart = billRefs ? ` toward ${billRefs}` : " (On-Account)";

  await SupplierLedgerEntry.create(
    [
      {
        supplierId: supplier._id,
        entryDate: paymentDate,
        entryType: "SUPPLIER_PAYMENT",
        creditPaise: 0,
        debitPaise: amountPaise,
        runningBalancePaise: supplier.outstandingPayablePaise,
        paymentMode: input.paymentMode,
        referenceType: "PAYMENT_OUT",
        referenceId: createdPayment._id,
        referenceNumber: paymentNumber,
        description: `Payment ${paymentNumber} (${modeLabel})${allocPart}${refPart}`,
        createdBy: actorId,
      },
    ],
    { session }
  );

  await recordAuditLog(
    {
      actor,
      action: "SUPPLIER_PAYMENT_RECORDED",
      entityType: "SUPPLIER_PAYMENT",
      entityId: createdPayment._id.toString(),
      entityLabel: paymentNumber,
      summary: `Paid ${formatPaiseINR(amountPaise)} to ${supplier.name} via ${modeLabel} (${paymentNumber})`,
      metadata: {
        supplierId: supplier._id.toString(),
        amountPaise,
        paymentMode: input.paymentMode,
        allocations: appliedAllocations.map((a) => ({
          purchaseNumber: a.purchaseNumber,
          allocatedPaise: a.allocatedPaise,
        })),
        outstandingPayablePaise: supplier.outstandingPayablePaise,
      },
    },
    session
  );

  return {
    payment: serializeSupplierPayment(createdPayment as ISupplierPayment),
    supplier: serializeSupplier(supplier),
  };
}
