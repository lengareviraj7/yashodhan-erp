import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatPaiseINR, rupeesToPaise } from "@/lib/format";
import { parseDateRangeFilter } from "@/lib/validation/common";
import {
  calculateProductionBatchCostPaise,
  type ProductionAllocationMethod,
} from "@/lib/domain/product-pricing";
import {
  JobWorkOrder,
  type IJobWorkOrder,
  type JobWorkStatus,
} from "@/models/JobWorkOrder";
import {
  ProductionReceipt,
  type IProductionReceipt,
} from "@/models/ProductionReceipt";
import { RawMaterial } from "@/models/RawMaterial";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { StockMovement } from "@/models/StockMovement";
import { Supplier } from "@/models/Supplier";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { SupplierPayment } from "@/models/SupplierPayment";
import { getShopSettings } from "@/models/ShopSettings";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export interface JobWorkOrderDTO {
  _id: string;
  challanNumber: string;
  jobWorkerId: string;
  jobWorkerName: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  primaryColor: string;
  orderDate: string;
  issueDate: string;
  dispatchDate?: string;
  expectedReturnDate?: string;
  rawMaterialsIssued: Array<{
    rawMaterialId: string;
    materialCode: string;
    materialName: string;
    materialType: "FABRIC" | "TRIM";
    color: string;
    unit: string;
    quantityIssued: number;
    quantityReturned: number;
    costPerUnitPaise: number;
    totalCostPaise: number;
  }>;
  accessoriesSummary: string;
  accessoriesCostPaise: number;
  targetVariants: Array<{
    productVariantId: string;
    sku: string;
    color: string;
    size: string;
    plannedQty: number;
    receivedQty: number;
    rejectedQty: number;
  }>;
  totalPlannedPieces: number;
  totalReceivedPieces: number;
  totalRejectedPieces: number;
  totalIssuedFabricQty: number;
  totalReturnedFabricQty: number;
  netConsumedFabricQty: number;
  agreedStitchingRatePerPiecePaise: number;
  estimatedFabricCostPaise: number;
  allocatedFabricCostPaise: number;
  allocatedAccessoriesCostPaise: number;
  allocatedMaterialCostPaise: number;
  totalReturnedValuePaise: number;
  totalStitchingBilledPaise: number;
  totalExtraExpensePaise: number;
  totalBatchProductionCostPaise: number;
  costAllocationMethod: ProductionAllocationMethod;
  status: JobWorkStatus;
  instructions: string;
  notes: string;
  cancelReason: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionReceiptDTO {
  _id: string;
  receiptNumber: string;
  jobWorkOrderId: string;
  challanNumber: string;
  jobWorkerId: string;
  jobWorkerName: string;
  productStyleId: string;
  receiptDate: string;
  items: Array<{
    productVariantId: string;
    sku: string;
    color: string;
    size: string;
    acceptedQty: number;
    rejectedQty: number;
    fabricCostPerPiecePaise: number;
    stitchingRatePerPiecePaise: number;
    overheadCostPerPiecePaise: number;
    unitCostPaise: number;
  }>;
  totalAcceptedPieces: number;
  totalRejectedPieces: number;
  fabricConsumedCostPaise: number;
  accessoriesCostPaise: number;
  stitchingChargePaise: number;
  packagingCostPaise: number;
  transportCostPaise: number;
  otherFinishingCostPaise: number;
  totalBatchCostPaise: number;
  allocatedCostPerGoodShirtPaise: number;
  allocationMethod: ProductionAllocationMethod;
  wastageQuantity: number;
  wastageNotes: string;
  unusedMaterialsReturned: Array<{
    rawMaterialId: string;
    materialCode: string;
    materialName: string;
    unit: string;
    quantityReturned: number;
    unitCostPaise: number;
    totalValuePaise: number;
  }>;
  totalReturnedMaterialValuePaise: number;
  totalPayablePaise: number;
  paidAmountPaise: number;
  balancePayablePaise: number;
  paymentMode: string;
  paymentReferenceNo: string;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  status: string;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface JobWorkerSummaryDTO {
  _id: string;
  name: string;
  partyType: "FABRIC_SUPPLIER" | "JOB_WORKER" | "BOTH";
  contactPerson: string;
  phone: string;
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
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  totalWorkCompletedPieces: number;
  totalDefectivePieces: number;
  totalFabricIssuedQty: number;
  totalStitchingChargesPaise: number;
}

export interface JobWorkReportDTO {
  totalOrders: number;
  draftOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalPlannedPieces: number;
  totalShirtsProduced: number;
  defectiveQuantity: number;
  defectRatePercent: number;
  totalFabricIssuedQty: number;
  totalUnusedFabricReturnedQty: number;
  netFabricConsumedQty: number;
  totalWastageQty: number;
  totalFabricConsumedCostPaise: number;
  totalAccessoriesCostPaise: number;
  totalStitchingCostPaise: number;
  totalOverheadsCostPaise: number;
  productionCostPaise: number;
  avgCostPerGoodShirtPaise: number;
  jobWorkerPayablePaise: number;
  byWorker: Array<{
    workerId: string;
    workerName: string;
    ordersCount: number;
    completedOrders: number;
    goodShirts: number;
    defectiveShirts: number;
    fabricIssuedQty: number;
    productionCostPaise: number;
    stitchingChargesPaise: number;
    outstandingPayablePaise: number;
  }>;
}

export function serializeJobWorkOrder(doc: IJobWorkOrder): JobWorkOrderDTO {
  const materials = doc.rawMaterialsIssued ?? [];
  let totalIssuedFabricQty = 0;
  let totalReturnedFabricQty = 0;

  for (const m of materials) {
    if ((m.materialType ?? "FABRIC") === "FABRIC") {
      totalIssuedFabricQty += m.quantityIssued || 0;
      totalReturnedFabricQty += m.quantityReturned || 0;
    }
  }

  return {
    _id: doc._id.toString(),
    challanNumber: doc.challanNumber,
    jobWorkerId: doc.jobWorkerId.toString(),
    jobWorkerName: doc.jobWorkerName,
    productStyleId: doc.productStyleId.toString(),
    styleCode: doc.styleCode,
    productName: doc.productName,
    primaryColor: doc.primaryColor || doc.targetVariants?.[0]?.color || "",
    orderDate: (doc.orderDate ?? doc.issueDate).toISOString(),
    issueDate: doc.issueDate.toISOString(),
    dispatchDate: doc.dispatchDate?.toISOString(),
    expectedReturnDate: doc.expectedReturnDate?.toISOString(),
    rawMaterialsIssued: materials.map((m) => ({
      rawMaterialId: m.rawMaterialId.toString(),
      materialCode: m.materialCode,
      materialName: m.materialName,
      materialType: m.materialType ?? "FABRIC",
      color: m.color ?? "",
      unit: m.unit,
      quantityIssued: round2(m.quantityIssued),
      quantityReturned: round2(m.quantityReturned ?? 0),
      costPerUnitPaise: m.costPerUnitPaise,
      totalCostPaise: m.totalCostPaise,
    })),
    accessoriesSummary: doc.accessoriesSummary || "",
    accessoriesCostPaise: doc.accessoriesCostPaise || 0,
    targetVariants: (doc.targetVariants ?? []).map((v) => ({
      productVariantId: v.productVariantId.toString(),
      sku: v.sku,
      color: v.color,
      size: v.size,
      plannedQty: v.plannedQty,
      receivedQty: v.receivedQty ?? 0,
      rejectedQty: v.rejectedQty ?? 0,
    })),
    totalPlannedPieces: doc.totalPlannedPieces,
    totalReceivedPieces: doc.totalReceivedPieces ?? 0,
    totalRejectedPieces: doc.totalRejectedPieces ?? 0,
    totalIssuedFabricQty: round2(totalIssuedFabricQty),
    totalReturnedFabricQty: round2(totalReturnedFabricQty),
    netConsumedFabricQty: round2(
      Math.max(0, totalIssuedFabricQty - totalReturnedFabricQty)
    ),
    agreedStitchingRatePerPiecePaise: doc.agreedStitchingRatePerPiecePaise,
    estimatedFabricCostPaise: doc.estimatedFabricCostPaise || 0,
    allocatedFabricCostPaise: doc.allocatedFabricCostPaise || 0,
    allocatedAccessoriesCostPaise: doc.allocatedAccessoriesCostPaise || 0,
    allocatedMaterialCostPaise: doc.allocatedMaterialCostPaise || 0,
    totalReturnedValuePaise: doc.totalReturnedValuePaise || 0,
    totalStitchingBilledPaise: doc.totalStitchingBilledPaise || 0,
    totalExtraExpensePaise: doc.totalExtraExpensePaise || 0,
    totalBatchProductionCostPaise: doc.totalBatchProductionCostPaise || 0,
    costAllocationMethod: doc.costAllocationMethod || "EQUAL_PER_GOOD_SHIRT",
    status: doc.status,
    instructions: doc.instructions || "",
    notes: doc.notes || "",
    cancelReason: doc.cancelReason || "",
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function serializeProductionReceipt(
  doc: IProductionReceipt
): ProductionReceiptDTO {
  const totalPayablePaise = doc.totalPayablePaise || 0;
  const paidAmountPaise = doc.paidAmountPaise || 0;
  const balancePayablePaise =
    typeof doc.balancePayablePaise === "number"
      ? doc.balancePayablePaise
      : Math.max(0, totalPayablePaise - paidAmountPaise);
  const paymentStatus: "PAID" | "PARTIAL" | "UNPAID" =
    balancePayablePaise <= 0
      ? "PAID"
      : paidAmountPaise > 0
        ? "PARTIAL"
        : "UNPAID";

  return {
    _id: doc._id.toString(),
    receiptNumber: doc.receiptNumber,
    jobWorkOrderId: doc.jobWorkOrderId.toString(),
    challanNumber: doc.challanNumber,
    jobWorkerId: doc.jobWorkerId.toString(),
    jobWorkerName: doc.jobWorkerName,
    productStyleId: doc.productStyleId.toString(),
    receiptDate: doc.receiptDate.toISOString(),
    items: (doc.items ?? []).map((it) => ({
      productVariantId: it.productVariantId.toString(),
      sku: it.sku,
      color: it.color,
      size: it.size,
      acceptedQty: it.acceptedQty,
      rejectedQty: it.rejectedQty ?? 0,
      fabricCostPerPiecePaise: it.fabricCostPerPiecePaise,
      stitchingRatePerPiecePaise: it.stitchingRatePerPiecePaise,
      overheadCostPerPiecePaise: it.overheadCostPerPiecePaise ?? 0,
      unitCostPaise: it.unitCostPaise,
    })),
    totalAcceptedPieces: doc.totalAcceptedPieces,
    totalRejectedPieces: doc.totalRejectedPieces ?? 0,
    fabricConsumedCostPaise: doc.fabricConsumedCostPaise ?? 0,
    accessoriesCostPaise: doc.accessoriesCostPaise ?? 0,
    stitchingChargePaise: doc.stitchingChargePaise,
    packagingCostPaise: doc.packagingCostPaise ?? 0,
    transportCostPaise: doc.transportCostPaise ?? 0,
    otherFinishingCostPaise: doc.otherFinishingCostPaise ?? 0,
    totalBatchCostPaise: doc.totalBatchCostPaise ?? 0,
    allocatedCostPerGoodShirtPaise: doc.allocatedCostPerGoodShirtPaise ?? 0,
    allocationMethod: doc.allocationMethod ?? "EQUAL_PER_GOOD_SHIRT",
    wastageQuantity: round2(doc.wastageQuantity ?? 0),
    wastageNotes: doc.wastageNotes ?? "",
    unusedMaterialsReturned: (doc.unusedMaterialsReturned ?? []).map((u) => ({
      rawMaterialId: u.rawMaterialId.toString(),
      materialCode: u.materialCode,
      materialName: u.materialName,
      unit: u.unit,
      quantityReturned: round2(u.quantityReturned),
      unitCostPaise: u.unitCostPaise,
      totalValuePaise: u.totalValuePaise,
    })),
    totalReturnedMaterialValuePaise: doc.totalReturnedMaterialValuePaise ?? 0,
    totalPayablePaise,
    paidAmountPaise,
    balancePayablePaise,
    paymentMode: doc.paymentMode,
    paymentReferenceNo: doc.paymentReferenceNo ?? "",
    paymentStatus,
    status: doc.status,
    notes: doc.notes ?? "",
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function listJobWorkDashboardData(
  options: {
    status?: string | null;
    jobWorkerId?: string | null;
    search?: string | null;
    from?: string | null;
    to?: string | null;
  } = {}
): Promise<{
  orders: JobWorkOrderDTO[];
  receipts: ProductionReceiptDTO[];
  jobWorkers: JobWorkerSummaryDTO[];
  report: JobWorkReportDTO;
}> {
  const dateRange = parseDateRangeFilter(options.from, options.to);
  const orderFilter: Record<string, unknown> = {};
  const receiptFilter: Record<string, unknown> = { status: "POSTED" };

  if (options.status && options.status !== "ALL") {
    orderFilter.status = options.status;
  }
  if (options.jobWorkerId && options.jobWorkerId !== "ALL") {
    const wid = new Types.ObjectId(options.jobWorkerId);
    orderFilter.jobWorkerId = wid;
    receiptFilter.jobWorkerId = wid;
  }
  if (dateRange) {
    orderFilter.issueDate = dateRange;
    receiptFilter.receiptDate = dateRange;
  }
  if (options.search && options.search.trim()) {
    const q = options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(q, "i");
    orderFilter.$or = [
      { challanNumber: regex },
      { jobWorkerName: regex },
      { productName: regex },
      { styleCode: regex },
      { primaryColor: regex },
    ];
  }

  // Always compute full worker stats over all non-cancelled activity, while respecting date/worker filters for report
  const reportOrderFilter: Record<string, unknown> = {};
  const reportReceiptFilter: Record<string, unknown> = { status: "POSTED" };
  if (options.jobWorkerId && options.jobWorkerId !== "ALL") {
    const wid = new Types.ObjectId(options.jobWorkerId);
    reportOrderFilter.jobWorkerId = wid;
    reportReceiptFilter.jobWorkerId = wid;
  }
  if (dateRange) {
    reportOrderFilter.issueDate = dateRange;
    reportReceiptFilter.receiptDate = dateRange;
  }

  const [orderDocs, receiptDocs, workerDocs, reportOrders, reportReceipts] =
    await Promise.all([
      JobWorkOrder.find(orderFilter)
        .sort({ issueDate: -1, createdAt: -1 })
        .limit(200)
        .lean(),
      ProductionReceipt.find(receiptFilter)
        .sort({ receiptDate: -1, createdAt: -1 })
        .limit(200)
        .lean(),
      Supplier.find({
        isDeleted: false,
        partyType: { $in: ["JOB_WORKER", "BOTH"] },
      })
        .sort({ isActive: -1, name: 1 })
        .lean(),
      JobWorkOrder.find(reportOrderFilter).lean(),
      ProductionReceipt.find(reportReceiptFilter).lean(),
    ]);

  const workerMetrics = new Map<
    string,
    {
      ordersCount: number;
      pendingOrders: number;
      completedOrders: number;
      goodShirts: number;
      defectiveShirts: number;
      fabricIssuedQty: number;
      productionCostPaise: number;
      stitchingChargesPaise: number;
    }
  >();

  let totalOrders = 0;
  let draftOrders = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalPlannedPieces = 0;
  let totalFabricIssuedQty = 0;
  let totalUnusedFabricReturnedQty = 0;

  for (const ord of reportOrders) {
    totalOrders++;
    const wid = ord.jobWorkerId.toString();
    const wStat = workerMetrics.get(wid) ?? {
      ordersCount: 0,
      pendingOrders: 0,
      completedOrders: 0,
      goodShirts: 0,
      defectiveShirts: 0,
      fabricIssuedQty: 0,
      productionCostPaise: 0,
      stitchingChargesPaise: 0,
    };
    wStat.ordersCount++;

    if (ord.status === "DRAFT") {
      draftOrders++;
      pendingOrders++;
      wStat.pendingOrders++;
    } else if (
      ord.status === "ISSUED" ||
      ord.status === "IN_PROGRESS" ||
      ord.status === "PARTIAL_RECEIVED"
    ) {
      pendingOrders++;
      wStat.pendingOrders++;
    } else if (ord.status === "COMPLETED") {
      completedOrders++;
      wStat.completedOrders++;
    } else if (ord.status === "CANCELLED") {
      cancelledOrders++;
    }

    if (ord.status !== "CANCELLED") {
      totalPlannedPieces += ord.totalPlannedPieces || 0;
    }

    if (ord.status !== "DRAFT" && ord.status !== "CANCELLED") {
      for (const m of ord.rawMaterialsIssued ?? []) {
        if ((m.materialType ?? "FABRIC") === "FABRIC") {
          totalFabricIssuedQty += m.quantityIssued || 0;
          totalUnusedFabricReturnedQty += m.quantityReturned || 0;
          wStat.fabricIssuedQty += m.quantityIssued || 0;
        }
      }
    }

    workerMetrics.set(wid, wStat);
  }

  let totalShirtsProduced = 0;
  let defectiveQuantity = 0;
  let totalWastageQty = 0;
  let totalFabricConsumedCostPaise = 0;
  let totalAccessoriesCostPaise = 0;
  let totalStitchingCostPaise = 0;
  let totalOverheadsCostPaise = 0;
  let productionCostPaise = 0;

  for (const rec of reportReceipts) {
    const good = rec.totalAcceptedPieces || 0;
    const bad = rec.totalRejectedPieces || 0;
    totalShirtsProduced += good;
    defectiveQuantity += bad;
    totalWastageQty += rec.wastageQuantity || 0;

    const fabricCost = rec.fabricConsumedCostPaise || 0;
    const accCost = rec.accessoriesCostPaise || 0;
    const stitchCost = rec.stitchingChargePaise || 0;
    const overheadCost =
      (rec.packagingCostPaise || 0) +
      (rec.transportCostPaise || 0) +
      (rec.otherFinishingCostPaise || 0);
    const batchCost =
      rec.totalBatchCostPaise && rec.totalBatchCostPaise > 0
        ? rec.totalBatchCostPaise
        : fabricCost + accCost + stitchCost + overheadCost;

    totalFabricConsumedCostPaise += fabricCost;
    totalAccessoriesCostPaise += accCost;
    totalStitchingCostPaise += stitchCost;
    totalOverheadsCostPaise += overheadCost;
    productionCostPaise += batchCost;

    const wid = rec.jobWorkerId.toString();
    const wStat = workerMetrics.get(wid);
    if (wStat) {
      wStat.goodShirts += good;
      wStat.defectiveShirts += bad;
      wStat.productionCostPaise += batchCost;
      wStat.stitchingChargesPaise += stitchCost;
    }
  }

  let jobWorkerPayablePaise = 0;
  const jobWorkers: JobWorkerSummaryDTO[] = workerDocs.map((w) => {
    const wid = w._id.toString();
    const m = workerMetrics.get(wid);
    if (
      !options.jobWorkerId ||
      options.jobWorkerId === "ALL" ||
      options.jobWorkerId === wid
    ) {
      jobWorkerPayablePaise += Math.max(0, w.outstandingPayablePaise || 0);
    }

    return {
      _id: wid,
      name: w.name,
      partyType: w.partyType,
      contactPerson: w.contactPerson || "",
      phone: w.phone || "",
      city: w.city || "",
      address: w.address || "",
      gstin: w.gstin || "",
      stateCode: w.stateCode || "27",
      defaultStitchingRatePaise: w.defaultStitchingRatePaise || 0,
      openingBalancePaise: w.openingBalancePaise || 0,
      totalBilledPaise: w.totalBilledPaise || 0,
      totalPaidPaise: w.totalPaidPaise || 0,
      outstandingPayablePaise: w.outstandingPayablePaise || 0,
      notes: w.notes || "",
      isActive: w.isActive,
      totalOrders: m?.ordersCount ?? 0,
      pendingOrders: m?.pendingOrders ?? 0,
      completedOrders: m?.completedOrders ?? 0,
      totalWorkCompletedPieces: m?.goodShirts ?? 0,
      totalDefectivePieces: m?.defectiveShirts ?? 0,
      totalFabricIssuedQty: round2(m?.fabricIssuedQty ?? 0),
      totalStitchingChargesPaise: m?.stitchingChargesPaise ?? 0,
    };
  });

  const totalInspected = totalShirtsProduced + defectiveQuantity;
  const defectRatePercent =
    totalInspected > 0
      ? round2((defectiveQuantity / totalInspected) * 100)
      : 0;
  const avgCostPerGoodShirtPaise =
    totalShirtsProduced > 0
      ? Math.round(productionCostPaise / totalShirtsProduced)
      : 0;

  const byWorker = jobWorkers.map((w) => ({
    workerId: w._id,
    workerName: w.name,
    ordersCount: w.totalOrders,
    completedOrders: w.completedOrders,
    goodShirts: w.totalWorkCompletedPieces,
    defectiveShirts: w.totalDefectivePieces,
    fabricIssuedQty: w.totalFabricIssuedQty,
    productionCostPaise: workerMetrics.get(w._id)?.productionCostPaise ?? 0,
    stitchingChargesPaise: w.totalStitchingChargesPaise,
    outstandingPayablePaise: w.outstandingPayablePaise,
  }));

  return {
    orders: orderDocs.map((o) => serializeJobWorkOrder(o as IJobWorkOrder)),
    receipts: receiptDocs.map((r) =>
      serializeProductionReceipt(r as IProductionReceipt)
    ),
    jobWorkers,
    report: {
      totalOrders,
      draftOrders,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      totalPlannedPieces,
      totalShirtsProduced,
      defectiveQuantity,
      defectRatePercent,
      totalFabricIssuedQty: round2(totalFabricIssuedQty),
      totalUnusedFabricReturnedQty: round2(totalUnusedFabricReturnedQty),
      netFabricConsumedQty: round2(
        Math.max(0, totalFabricIssuedQty - totalUnusedFabricReturnedQty)
      ),
      totalWastageQty: round2(totalWastageQty),
      totalFabricConsumedCostPaise,
      totalAccessoriesCostPaise,
      totalStitchingCostPaise,
      totalOverheadsCostPaise,
      productionCostPaise,
      avgCostPerGoodShirtPaise,
      jobWorkerPayablePaise,
      byWorker,
    },
  };
}

export async function getJobWorkOrderDetail(id: string): Promise<{
  order: JobWorkOrderDTO;
  receipts: ProductionReceiptDTO[];
  stockMovements: Array<{
    _id: string;
    itemType: string;
    stockBucket: string;
    skuLabel: string;
    movementType: string;
    quantityDelta: number;
    balanceAfter: number;
    unit: string;
    unitCostPaise: number;
    totalValuePaise: number;
    referenceNumber: string;
    notes: string;
    createdByName: string;
    createdAt: string;
  }>;
  jobWorker: {
    _id: string;
    name: string;
    contactPerson: string;
    phone: string;
    address: string;
    city: string;
    gstin: string;
  } | null;
  company: {
    companyName: string;
    address: string;
    city: string;
    state: string;
    phone: string;
    gstin: string;
  };
}> {
  const orderDoc = await JobWorkOrder.findById(id).lean();
  if (!orderDoc) {
    throw new ApiError(404, "Job work order not found");
  }

  const [receiptDocs, workerDoc, settings] = await Promise.all([
    ProductionReceipt.find({ jobWorkOrderId: orderDoc._id })
      .sort({ receiptDate: -1, createdAt: -1 })
      .lean(),
    Supplier.findById(orderDoc.jobWorkerId)
      .select("name contactPerson phone address city gstin")
      .lean(),
    getShopSettings(),
  ]);

  const receiptIds = receiptDocs.map((r) => r._id);
  const mvOr: Array<Record<string, unknown>> = [
    { referenceType: "JOB_WORK_ORDER", referenceId: orderDoc._id },
  ];
  if (receiptIds.length > 0) {
    mvOr.push({
      referenceType: "PRODUCTION_RECEIPT",
      referenceId: { $in: receiptIds },
    });
  }
  const movementDocs = await StockMovement.find({ $or: mvOr })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  return {
    order: serializeJobWorkOrder(orderDoc as IJobWorkOrder),
    receipts: receiptDocs.map((r) =>
      serializeProductionReceipt(r as IProductionReceipt)
    ),
    stockMovements: movementDocs.map((m) => ({
      _id: m._id.toString(),
      itemType: m.itemType,
      stockBucket: m.stockBucket ?? "SELLABLE",
      skuLabel: m.skuLabel,
      movementType: m.movementType,
      quantityDelta: m.quantityDelta,
      balanceAfter: m.balanceAfter,
      unit: m.unit,
      unitCostPaise: m.unitCostPaise,
      totalValuePaise: m.totalValuePaise,
      referenceNumber: m.referenceNumber || "",
      notes: m.notes || "",
      createdByName: m.createdByName,
      createdAt: m.createdAt.toISOString(),
    })),
    jobWorker: workerDoc
      ? {
          _id: workerDoc._id.toString(),
          name: workerDoc.name,
          contactPerson: workerDoc.contactPerson || "",
          phone: workerDoc.phone || "",
          address: workerDoc.address || "",
          city: workerDoc.city || "",
          gstin: workerDoc.gstin || "",
        }
      : null,
    company: {
      companyName: settings.companyName,
      address: settings.address || "",
      city: settings.city || "",
      state: settings.state || "",
      phone: settings.phone || "",
      gstin: settings.gstin || "",
    },
  };
}

async function resolveMaterialsAndDeductOnDispatch(params: {
  rawMaterialsInput: Array<{ rawMaterialId: string; quantityIssued: number }>;
  deductStock: boolean;
  challanNumber: string;
  orderId: Types.ObjectId;
  workerName: string;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}) {
  const consolidated = new Map<string, number>();
  for (const row of params.rawMaterialsInput) {
    consolidated.set(
      row.rawMaterialId,
      round2((consolidated.get(row.rawMaterialId) ?? 0) + row.quantityIssued)
    );
  }

  const actorId = new Types.ObjectId(params.actor.id);
  const resolvedItems: Array<{
    rawMaterialId: Types.ObjectId;
    materialCode: string;
    materialName: string;
    materialType: "FABRIC" | "TRIM";
    color: string;
    unit: string;
    quantityIssued: number;
    quantityReturned: number;
    costPerUnitPaise: number;
    totalCostPaise: number;
  }> = [];

  for (const [matId, qty] of consolidated.entries()) {
    if (qty <= 0) continue;

    if (params.deductStock) {
      const updatedMat = await RawMaterial.findOneAndUpdate(
        {
          _id: matId,
          isDeleted: false,
          isActive: true,
          currentStock: { $gte: qty },
        },
        {
          $inc: { currentStock: -qty },
          $set: { updatedBy: actorId },
        },
        { returnDocument: "after", session: params.session }
      );

      if (!updatedMat) {
        const existingMat = await RawMaterial.findOne({
          _id: matId,
          isDeleted: false,
        }).session(params.session);
        if (!existingMat) {
          throw new ApiError(404, "Selected raw material / fabric not found");
        }
        if (!existingMat.isActive) {
          throw new ApiError(
            400,
            `${existingMat.name} (${existingMat.code}) is inactive and cannot be issued`
          );
        }
        throw new ApiError(
          400,
          `Insufficient stock for ${existingMat.name} (${existingMat.code}): available ${existingMat.currentStock} ${existingMat.unit}, requested ${qty} ${existingMat.unit}`
        );
      }

      const unitCostPaise = updatedMat.avgCostPerUnitPaise || 0;
      const totalCostPaise = Math.round(qty * unitCostPaise);

      resolvedItems.push({
        rawMaterialId: updatedMat._id,
        materialCode: updatedMat.code,
        materialName: updatedMat.name,
        materialType: updatedMat.materialType,
        color: updatedMat.color || "",
        unit: updatedMat.unit,
        quantityIssued: qty,
        quantityReturned: 0,
        costPerUnitPaise: unitCostPaise,
        totalCostPaise,
      });

      await StockMovement.create(
        [
          {
            itemType: "RAW_MATERIAL",
            stockBucket: "SELLABLE",
            rawMaterialId: updatedMat._id,
            skuLabel: updatedMat.code,
            movementType: "JOB_ISSUE",
            quantityDelta: -qty,
            balanceAfter: round2(updatedMat.currentStock),
            unit: updatedMat.unit,
            unitCostPaise,
            totalValuePaise: -totalCostPaise,
            referenceType: "JOB_WORK_ORDER",
            referenceId: params.orderId,
            referenceNumber: params.challanNumber,
            notes: `Dispatched to ${params.workerName} (${params.challanNumber})`,
            createdBy: actorId,
            createdByName: params.actor.name,
          },
        ],
        { session: params.session }
      );
    } else {
      const mat = await RawMaterial.findOne({
        _id: matId,
        isDeleted: false,
      }).session(params.session);
      if (!mat) {
        throw new ApiError(404, "Selected raw material / fabric not found");
      }
      const unitCostPaise = mat.avgCostPerUnitPaise || 0;
      resolvedItems.push({
        rawMaterialId: mat._id,
        materialCode: mat.code,
        materialName: mat.name,
        materialType: mat.materialType,
        color: mat.color || "",
        unit: mat.unit,
        quantityIssued: qty,
        quantityReturned: 0,
        costPerUnitPaise: unitCostPaise,
        totalCostPaise: Math.round(qty * unitCostPaise),
      });
    }
  }

  return resolvedItems;
}

async function resolveTargetVariants(params: {
  productStyleId: Types.ObjectId;
  primaryColor: string;
  targets: Array<{ productVariantId: string; plannedQty: number }>;
  session: ClientSession;
}) {
  const qtyByVar = new Map<string, number>();
  for (const row of params.targets) {
    qtyByVar.set(
      row.productVariantId,
      (qtyByVar.get(row.productVariantId) ?? 0) + row.plannedQty
    );
  }

  const varIds = Array.from(qtyByVar.keys()).map((id) => new Types.ObjectId(id));
  const variantDocs = await ProductVariant.find({
    _id: { $in: varIds },
    productStyleId: params.productStyleId,
    isDeleted: false,
    isActive: true,
  }).session(params.session);

  if (variantDocs.length !== varIds.length) {
    throw new ApiError(
      400,
      "One or more selected shirt variants are missing, inactive, or do not belong to the chosen product design"
    );
  }

  const colorNorm = params.primaryColor.trim().toLowerCase();
  return variantDocs.map((v) => {
    if (v.color.trim().toLowerCase() !== colorNorm) {
      throw new ApiError(
        400,
        `Variant ${v.sku} belongs to colour ${v.color}, not ${params.primaryColor}`
      );
    }
    return {
      productVariantId: v._id,
      sku: v.sku,
      color: v.color,
      size: v.size,
      plannedQty: qtyByVar.get(v._id.toString()) ?? 1,
      receivedQty: 0,
      rejectedQty: 0,
    };
  });
}

export async function createJobWorkOrder(params: {
  input: {
    challanNumber?: string;
    jobWorkerId: string;
    productStyleId: string;
    primaryColor: string;
    orderDate: string;
    dispatchDate?: string;
    expectedReturnDate?: string;
    status: "DRAFT" | "ISSUED";
    rawMaterialsIssued: Array<{ rawMaterialId: string; quantityIssued: number }>;
    targetVariants: Array<{ productVariantId: string; plannedQty: number }>;
    agreedStitchingRatePerPiece: number;
    accessoriesSummary: string;
    accessoriesCost: number;
    costAllocationMethod: ProductionAllocationMethod;
    instructions: string;
    notes: string;
  };
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<JobWorkOrderDTO> {
  const { input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const settings = await getShopSettings();

  const worker = await Supplier.findOne({
    _id: input.jobWorkerId,
    isDeleted: false,
    isActive: true,
  }).session(session);
  const style = await ProductStyle.findOne({
    _id: input.productStyleId,
    isDeleted: false,
  }).session(session);

  if (!worker) {
    throw new ApiError(404, "Selected job worker not found or inactive");
  }
  if (worker.partyType === "FABRIC_SUPPLIER") {
    throw new ApiError(
      400,
      `${worker.name} is registered only as a Fabric Supplier. Set role to Job Worker or Both to assign batches.`
    );
  }
  if (!style) {
    throw new ApiError(404, "Selected product design not found");
  }

  const orderDate = new Date(input.orderDate);
  if (Number.isNaN(orderDate.getTime())) {
    throw new ApiError(400, "Invalid order date");
  }

  let dispatchDate: Date | undefined;
  if (input.status === "ISSUED") {
    dispatchDate = input.dispatchDate ? new Date(input.dispatchDate) : orderDate;
    if (Number.isNaN(dispatchDate.getTime())) {
      throw new ApiError(400, "Invalid dispatch date");
    }
  }

  let expectedReturnDate: Date | undefined;
  if (input.expectedReturnDate) {
    expectedReturnDate = new Date(input.expectedReturnDate);
    if (Number.isNaN(expectedReturnDate.getTime())) {
      throw new ApiError(400, "Invalid expected completion date");
    }
  }

  const challanNumber =
    input.challanNumber && input.challanNumber.trim().length > 0
      ? input.challanNumber.trim().toUpperCase()
      : await getNextSequence(
          "JOB_WORK",
          settings.jobChallanPrefix || "JW",
          session
        );

  const preOrderId = new Types.ObjectId();

  const targetVariants = await resolveTargetVariants({
    productStyleId: style._id,
    primaryColor: input.primaryColor,
    targets: input.targetVariants,
    session,
  });

  const isDispatched = input.status === "ISSUED";
  if (isDispatched && input.rawMaterialsIssued.length === 0) {
    throw new ApiError(
      400,
      "Select at least one raw fabric/material row before dispatching"
    );
  }

  const resolvedMaterials = await resolveMaterialsAndDeductOnDispatch({
    rawMaterialsInput: input.rawMaterialsIssued,
    deductStock: isDispatched,
    challanNumber,
    orderId: preOrderId,
    workerName: worker.name,
    actor,
    session,
  });

  const agreedRatePaise = rupeesToPaise(input.agreedStitchingRatePerPiece);
  const accessoriesCostPaise = rupeesToPaise(input.accessoriesCost);

  const [created] = await JobWorkOrder.create(
    [
      {
        _id: preOrderId,
        challanNumber,
        jobWorkerId: worker._id,
        jobWorkerName: worker.name,
        productStyleId: style._id,
        styleCode: style.styleCode,
        productName: style.name,
        primaryColor: input.primaryColor.trim(),
        orderDate,
        issueDate: dispatchDate ?? orderDate,
        dispatchDate,
        expectedReturnDate,
        rawMaterialsIssued: resolvedMaterials,
        accessoriesSummary: input.accessoriesSummary.trim(),
        accessoriesCostPaise,
        targetVariants,
        agreedStitchingRatePerPiecePaise: agreedRatePaise,
        costAllocationMethod: input.costAllocationMethod,
        status: input.status,
        instructions: input.instructions.trim(),
        notes: input.notes.trim(),
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  await recordAuditLog(
    {
      actor,
      action: isDispatched ? "JOB_WORK_DISPATCHED" : "JOB_WORK_DRAFT_CREATED",
      entityType: "JOB_WORK_ORDER",
      entityId: created._id.toString(),
      entityLabel: created.challanNumber,
      summary: `${isDispatched ? "Dispatched" : "Created draft"} job work ${created.challanNumber} (${created.productName} — ${created.primaryColor}, ${created.totalPlannedPieces} shirts) to ${worker.name}`,
      metadata: {
        jobWorkerId: worker._id.toString(),
        status: created.status,
        totalPlannedPieces: created.totalPlannedPieces,
        estimatedFabricCostPaise: created.estimatedFabricCostPaise,
      },
    },
    session
  );

  return serializeJobWorkOrder(created as IJobWorkOrder);
}

export async function dispatchJobWorkOrder(params: {
  orderId: string;
  dispatchDate?: string;
  rawMaterialsIssued?: Array<{ rawMaterialId: string; quantityIssued: number }>;
  instructions?: string;
  notes?: string;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<JobWorkOrderDTO> {
  const order = await JobWorkOrder.findById(params.orderId).session(
    params.session
  );
  if (!order) {
    throw new ApiError(404, "Job work order not found");
  }
  if (order.status !== "DRAFT") {
    throw new ApiError(
      400,
      `Order ${order.challanNumber} is already ${order.status} and cannot be dispatched again`
    );
  }

  const dispatchDate = params.dispatchDate
    ? new Date(params.dispatchDate)
    : new Date();
  if (Number.isNaN(dispatchDate.getTime())) {
    throw new ApiError(400, "Invalid dispatch date");
  }

  const rawMaterialsInput =
    params.rawMaterialsIssued && params.rawMaterialsIssued.length > 0
      ? params.rawMaterialsIssued
      : order.rawMaterialsIssued.map((m) => ({
          rawMaterialId: m.rawMaterialId.toString(),
          quantityIssued: m.quantityIssued,
        }));

  if (rawMaterialsInput.length === 0) {
    throw new ApiError(
      400,
      "At least one raw fabric/material row must be selected before dispatching"
    );
  }

  const resolvedMaterials = await resolveMaterialsAndDeductOnDispatch({
    rawMaterialsInput,
    deductStock: true,
    challanNumber: order.challanNumber,
    orderId: order._id,
    workerName: order.jobWorkerName,
    actor: params.actor,
    session: params.session,
  });

  order.rawMaterialsIssued = resolvedMaterials;
  order.dispatchDate = dispatchDate;
  order.issueDate = dispatchDate;
  order.status = "ISSUED";
  if (params.instructions !== undefined) {
    order.instructions = params.instructions.trim();
  }
  if (params.notes !== undefined) {
    order.notes = params.notes.trim();
  }
  await order.save({ session: params.session });

  await recordAuditLog(
    {
      actor: params.actor,
      action: "JOB_WORK_DISPATCHED",
      entityType: "JOB_WORK_ORDER",
      entityId: order._id.toString(),
      entityLabel: order.challanNumber,
      summary: `Dispatched materials for draft job order ${order.challanNumber} to ${order.jobWorkerName}`,
      metadata: {
        dispatchDate: dispatchDate.toISOString(),
        estimatedFabricCostPaise: order.estimatedFabricCostPaise,
      },
    },
    params.session
  );

  return serializeJobWorkOrder(order as IJobWorkOrder);
}

export async function updateDraftJobWorkOrder(params: {
  orderId: string;
  input: {
    jobWorkerId?: string;
    productStyleId?: string;
    primaryColor?: string;
    orderDate?: string;
    expectedReturnDate?: string;
    rawMaterialsIssued?: Array<{ rawMaterialId: string; quantityIssued: number }>;
    targetVariants?: Array<{ productVariantId: string; plannedQty: number }>;
    agreedStitchingRatePerPiece?: number;
    accessoriesSummary?: string;
    accessoriesCost?: number;
    costAllocationMethod?: ProductionAllocationMethod;
    instructions?: string;
    notes?: string;
  };
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<JobWorkOrderDTO> {
  const order = await JobWorkOrder.findById(params.orderId).session(
    params.session
  );
  if (!order) {
    throw new ApiError(404, "Job work order not found");
  }
  if (order.status !== "DRAFT") {
    throw new ApiError(
      400,
      "Only Draft orders can be edited directly. Use status actions or Production Receipts on dispatched batches."
    );
  }

  const { input, session } = params;
  if (input.jobWorkerId) {
    const worker = await Supplier.findOne({
      _id: input.jobWorkerId,
      isDeleted: false,
      isActive: true,
    }).session(session);
    if (!worker || worker.partyType === "FABRIC_SUPPLIER") {
      throw new ApiError(400, "Invalid active job worker selected");
    }
    order.jobWorkerId = worker._id;
    order.jobWorkerName = worker.name;
  }

  const styleId = input.productStyleId
    ? new Types.ObjectId(input.productStyleId)
    : order.productStyleId;
  const color = input.primaryColor?.trim() || order.primaryColor;

  if (input.productStyleId) {
    const style = await ProductStyle.findOne({
      _id: styleId,
      isDeleted: false,
    }).session(session);
    if (!style) throw new ApiError(404, "Product design not found");
    order.productStyleId = style._id;
    order.styleCode = style.styleCode;
    order.productName = style.name;
  }

  if (input.primaryColor) {
    order.primaryColor = color;
  }

  if (input.targetVariants) {
    order.targetVariants = await resolveTargetVariants({
      productStyleId: order.productStyleId,
      primaryColor: order.primaryColor,
      targets: input.targetVariants,
      session,
    });
  }

  if (input.rawMaterialsIssued) {
    order.rawMaterialsIssued = await resolveMaterialsAndDeductOnDispatch({
      rawMaterialsInput: input.rawMaterialsIssued,
      deductStock: false,
      challanNumber: order.challanNumber,
      orderId: order._id,
      workerName: order.jobWorkerName,
      actor: params.actor,
      session,
    });
  }

  if (input.orderDate) {
    const d = new Date(input.orderDate);
    if (Number.isNaN(d.getTime())) throw new ApiError(400, "Invalid order date");
    order.orderDate = d;
    order.issueDate = d;
  }
  if (input.expectedReturnDate !== undefined) {
    order.expectedReturnDate = input.expectedReturnDate
      ? new Date(input.expectedReturnDate)
      : undefined;
  }
  if (input.agreedStitchingRatePerPiece !== undefined) {
    order.agreedStitchingRatePerPiecePaise = rupeesToPaise(
      input.agreedStitchingRatePerPiece
    );
  }
  if (input.accessoriesSummary !== undefined) {
    order.accessoriesSummary = input.accessoriesSummary.trim();
  }
  if (input.accessoriesCost !== undefined) {
    order.accessoriesCostPaise = rupeesToPaise(input.accessoriesCost);
  }
  if (input.costAllocationMethod !== undefined) {
    order.costAllocationMethod = input.costAllocationMethod;
  }
  if (input.instructions !== undefined) {
    order.instructions = input.instructions.trim();
  }
  if (input.notes !== undefined) {
    order.notes = input.notes.trim();
  }

  await order.save({ session });
  return serializeJobWorkOrder(order as IJobWorkOrder);
}

export async function updateJobWorkOrderStatus(params: {
  orderId: string;
  targetStatus: "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  reason?: string;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<JobWorkOrderDTO> {
  const actorId = new Types.ObjectId(params.actor.id);
  const order = await JobWorkOrder.findById(params.orderId).session(
    params.session
  );
  if (!order) {
    throw new ApiError(404, "Job work order not found");
  }

  if (params.targetStatus === "IN_PROGRESS") {
    if (order.status !== "ISSUED") {
      throw new ApiError(
        400,
        `Only Material Issued batches can transition to In Production (currently ${order.status})`
      );
    }
    order.status = "IN_PROGRESS";
  } else if (params.targetStatus === "COMPLETED") {
    if (
      order.status !== "ISSUED" &&
      order.status !== "IN_PROGRESS" &&
      order.status !== "PARTIAL_RECEIVED"
    ) {
      throw new ApiError(
        400,
        `Cannot mark ${order.status} order as Completed`
      );
    }
    if (order.totalReceivedPieces + order.totalRejectedPieces <= 0) {
      throw new ApiError(
        400,
        "Record at least one Production Receipt before marking a batch Completed, or Cancel it to return raw materials"
      );
    }
    order.status = "COMPLETED";
  } else if (params.targetStatus === "CANCELLED") {
    if (order.status === "CANCELLED") {
      throw new ApiError(400, "Order is already cancelled");
    }
    if (order.status === "COMPLETED") {
      throw new ApiError(400, "Completed orders cannot be cancelled");
    }

    const receiptCount = await ProductionReceipt.countDocuments({
      jobWorkOrderId: order._id,
      status: "POSTED",
    }).session(params.session);

    if (
      receiptCount > 0 ||
      order.totalReceivedPieces > 0 ||
      order.totalRejectedPieces > 0
    ) {
      throw new ApiError(
        400,
        "Cannot cancel an order that already has production receipts posted"
      );
    }

    // If raw materials were deducted on dispatch, return remaining balance back to raw inventory
    if (order.status !== "DRAFT") {
      for (const mat of order.rawMaterialsIssued) {
        const unreturnedQty = round2(
          mat.quantityIssued - (mat.quantityReturned ?? 0)
        );
        if (unreturnedQty <= 0) continue;

        const restored = await RawMaterial.findOneAndUpdate(
          { _id: mat.rawMaterialId, isDeleted: false },
          {
            $inc: { currentStock: unreturnedQty },
            $set: { updatedBy: actorId },
          },
          { returnDocument: "after", session: params.session }
        );
        if (restored) {
          mat.quantityReturned = round2(
            (mat.quantityReturned ?? 0) + unreturnedQty
          );
          const returnValue = Math.round(unreturnedQty * mat.costPerUnitPaise);
          order.totalReturnedValuePaise =
            (order.totalReturnedValuePaise || 0) + returnValue;

          await StockMovement.create(
            [
              {
                itemType: "RAW_MATERIAL",
                stockBucket: "SELLABLE",
                rawMaterialId: restored._id,
                skuLabel: restored.code,
                movementType: "JOB_RETURN",
                quantityDelta: unreturnedQty,
                balanceAfter: round2(restored.currentStock),
                unit: restored.unit,
                unitCostPaise: mat.costPerUnitPaise,
                totalValuePaise: returnValue,
                referenceType: "JOB_WORK_ORDER",
                referenceId: order._id,
                referenceNumber: order.challanNumber,
                notes: `Returned issued material on cancellation of ${order.challanNumber}`,
                createdBy: actorId,
                createdByName: params.actor.name,
              },
            ],
            { session: params.session }
          );
        }
      }
    }

    order.status = "CANCELLED";
    order.cancelledAt = new Date();
    order.cancelledBy = actorId;
    order.cancelReason = params.reason?.trim() || "Cancelled by operator";
  }

  await order.save({ session: params.session });

  await recordAuditLog(
    {
      actor: params.actor,
      action: `JOB_WORK_${params.targetStatus}`,
      entityType: "JOB_WORK_ORDER",
      entityId: order._id.toString(),
      entityLabel: order.challanNumber,
      summary: `Updated job work ${order.challanNumber} status to ${params.targetStatus}`,
    },
    params.session
  );

  return serializeJobWorkOrder(order as IJobWorkOrder);
}

export async function recordProductionReceipt(params: {
  orderId: string;
  input: {
    receiptDate: string;
    items: Array<{
      productVariantId: string;
      acceptedQty: number;
      rejectedQty: number;
      weightFactor?: number;
    }>;
    stitchingCharges: number;
    accessoriesCost: number;
    packagingCost: number;
    transportCost: number;
    otherFinishingCost: number;
    wastageQuantity: number;
    wastageNotes: string;
    unusedMaterialsReturned: Array<{
      rawMaterialId: string;
      quantityReturned: number;
    }>;
    allocationMethod?: ProductionAllocationMethod;
    paidAmount: number;
    paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CREDIT" | "CHEQUE";
    paymentReferenceNo: string;
    markCompleted?: boolean;
    notes: string;
  };
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<{
  order: JobWorkOrderDTO;
  receipt: ProductionReceiptDTO;
}> {
  const { orderId, input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const settings = await getShopSettings();

  const order = await JobWorkOrder.findById(orderId).session(session);
  if (!order) {
    throw new ApiError(404, "Job work order not found");
  }
  if (
    order.status !== "ISSUED" &&
    order.status !== "IN_PROGRESS" &&
    order.status !== "PARTIAL_RECEIVED"
  ) {
    throw new ApiError(
      400,
      `Cannot record production receipt when order status is ${order.status}`
    );
  }

  const receiptDate = new Date(input.receiptDate);
  if (Number.isNaN(receiptDate.getTime())) {
    throw new ApiError(400, "Invalid receipt date");
  }

  const worker = await Supplier.findOne({
    _id: order.jobWorkerId,
    isDeleted: false,
  }).session(session);
  if (!worker) {
    throw new ApiError(404, "Linked job worker record not found");
  }

  // Merge and validate variant quantities against targetVariants of this order
  const orderVarMap = new Map(
    order.targetVariants.map((tv) => [tv.productVariantId.toString(), tv])
  );
  const mergedItems = new Map<
    string,
    { acceptedQty: number; rejectedQty: number; weightFactor?: number }
  >();
  for (const row of input.items) {
    if (!orderVarMap.has(row.productVariantId)) {
      throw new ApiError(
        400,
        "Received variant does not belong to this job work batch"
      );
    }
    const existing = mergedItems.get(row.productVariantId) ?? {
      acceptedQty: 0,
      rejectedQty: 0,
      weightFactor: row.weightFactor,
    };
    existing.acceptedQty += row.acceptedQty;
    existing.rejectedQty += row.rejectedQty;
    if (row.weightFactor) existing.weightFactor = row.weightFactor;
    mergedItems.set(row.productVariantId, existing);
  }

  const receiptAcceptedTotal = Array.from(mergedItems.values()).reduce(
    (s, r) => s + r.acceptedQty,
    0
  );
  const receiptRejectedTotal = Array.from(mergedItems.values()).reduce(
    (s, r) => s + r.rejectedQty,
    0
  );

  if (receiptAcceptedTotal + receiptRejectedTotal <= 0) {
    throw new ApiError(
      400,
      "Enter at least 1 good or defective shirt quantity"
    );
  }

  // Generate receipt sequence upfront so unused material returns link cleanly
  const receiptNumber = await getNextSequence(
    "PRODUCTION_RECEIPT",
    settings.productionReceiptPrefix || "PRD",
    session
  );
  const preReceiptId = new Types.ObjectId();

  // 1. Return unused raw fabric/material back into RawMaterial inventory first
  const mergedReturns = new Map<string, number>();
  for (const ret of input.unusedMaterialsReturned ?? []) {
    mergedReturns.set(
      ret.rawMaterialId,
      round2((mergedReturns.get(ret.rawMaterialId) ?? 0) + ret.quantityReturned)
    );
  }

  const unusedMaterialsReturnedDocs: Array<{
    rawMaterialId: Types.ObjectId;
    materialCode: string;
    materialName: string;
    unit: string;
    quantityReturned: number;
    unitCostPaise: number;
    totalValuePaise: number;
  }> = [];
  let totalReturnedMaterialValuePaise = 0;

  for (const [matId, qtyRet] of mergedReturns.entries()) {
    if (qtyRet <= 0) continue;

    const issuedLine = order.rawMaterialsIssued.find(
      (m) => m.rawMaterialId.toString() === matId
    );
    if (!issuedLine) {
      throw new ApiError(
        400,
        "Cannot return material that was not issued on this job work order"
      );
    }
    const maxReturnable = round2(
      issuedLine.quantityIssued - (issuedLine.quantityReturned ?? 0)
    );
    if (qtyRet > maxReturnable + 0.0001) {
      throw new ApiError(
        400,
        `Return quantity (${qtyRet} ${issuedLine.unit}) exceeds remaining issued balance (${maxReturnable} ${issuedLine.unit}) for ${issuedLine.materialName}`
      );
    }

    const matDoc = await RawMaterial.findOne({
      _id: matId,
      isDeleted: false,
    }).session(session);
    if (!matDoc) {
      throw new ApiError(404, "Raw material record for return not found");
    }

    const returnUnitCost = issuedLine.costPerUnitPaise;
    const returnValPaise = Math.round(qtyRet * returnUnitCost);

    const prevRawStock = matDoc.currentStock || 0;
    const nextRawStock = round2(prevRawStock + qtyRet);
    const nextAvgCost =
      prevRawStock <= 0
        ? returnUnitCost
        : Math.round(
            (prevRawStock * matDoc.avgCostPerUnitPaise + returnValPaise) /
              nextRawStock
          );

    matDoc.currentStock = nextRawStock;
    matDoc.avgCostPerUnitPaise = nextAvgCost;
    matDoc.updatedBy = actorId;
    await matDoc.save({ session });

    issuedLine.quantityReturned = round2(
      (issuedLine.quantityReturned ?? 0) + qtyRet
    );
    order.totalReturnedValuePaise =
      (order.totalReturnedValuePaise || 0) + returnValPaise;
    totalReturnedMaterialValuePaise += returnValPaise;

    unusedMaterialsReturnedDocs.push({
      rawMaterialId: matDoc._id,
      materialCode: matDoc.code,
      materialName: matDoc.name,
      unit: matDoc.unit,
      quantityReturned: qtyRet,
      unitCostPaise: returnUnitCost,
      totalValuePaise: returnValPaise,
    });

    await StockMovement.create(
      [
        {
          itemType: "RAW_MATERIAL",
          stockBucket: "SELLABLE",
          rawMaterialId: matDoc._id,
          skuLabel: matDoc.code,
          movementType: "JOB_RETURN",
          quantityDelta: qtyRet,
          balanceAfter: nextRawStock,
          unit: matDoc.unit,
          unitCostPaise: returnUnitCost,
          totalValuePaise: returnValPaise,
          referenceType: "PRODUCTION_RECEIPT",
          referenceId: preReceiptId,
          referenceNumber: receiptNumber,
          notes: `Unused material returned from ${order.challanNumber} (${receiptNumber})`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  }

  // 2. Compute net remaining Fabric & Accessories pools from order (after returns & prior receipts)
  let netBatchFabricPaise = 0;
  let netBatchTrimsPaise = 0;
  for (const m of order.rawMaterialsIssued) {
    const netQty = Math.max(
      0,
      m.quantityIssued - (m.quantityReturned ?? 0)
    );
    const val = Math.round(netQty * m.costPerUnitPaise);
    if ((m.materialType ?? "FABRIC") === "TRIM") {
      netBatchTrimsPaise += val;
    } else {
      netBatchFabricPaise += val;
    }
  }

  const unallocatedFabricPoolPaise = Math.max(
    0,
    netBatchFabricPaise - (order.allocatedFabricCostPaise || 0)
  );
  const unallocatedAccessoriesPoolPaise = Math.max(
    0,
    netBatchTrimsPaise +
      (order.accessoriesCostPaise || 0) -
      (order.allocatedAccessoriesCostPaise || 0)
  );

  const prevAccounted =
    (order.totalReceivedPieces || 0) + (order.totalRejectedPieces || 0);
  const newTotalAccounted =
    prevAccounted + receiptAcceptedTotal + receiptRejectedTotal;
  const remainingPlannedPieces = Math.max(
    receiptAcceptedTotal,
    order.totalPlannedPieces - prevAccounted
  );
  const isClosingBatch =
    input.markCompleted !== undefined
      ? Boolean(input.markCompleted)
      : newTotalAccounted >= order.totalPlannedPieces;

  const stitchingChargePaise = rupeesToPaise(input.stitchingCharges);
  const receiptAccessoriesCostPaise = rupeesToPaise(input.accessoriesCost);
  const packagingCostPaise = rupeesToPaise(input.packagingCost);
  const transportCostPaise = rupeesToPaise(input.transportCost);
  const otherFinishingCostPaise = rupeesToPaise(input.otherFinishingCost);

  const allocationMethod: ProductionAllocationMethod =
    input.allocationMethod ??
    order.costAllocationMethod ??
    "EQUAL_PER_GOOD_SHIRT";

  const costCalc = calculateProductionBatchCostPaise({
    items: Array.from(mergedItems.entries())
      .filter(([, q]) => q.acceptedQty + q.rejectedQty > 0)
      .map(([varId, q]) => ({
        productVariantId: varId,
        size: orderVarMap.get(varId)!.size,
        acceptedQty: q.acceptedQty,
        rejectedQty: q.rejectedQty,
        weightFactor: q.weightFactor,
      })),
    unallocatedFabricPoolPaise,
    unallocatedAccessoriesPoolPaise,
    remainingPlannedPieces,
    isClosingBatch,
    receiptAccessoriesCostPaise,
    stitchingCostPaise: stitchingChargePaise,
    packagingCostPaise,
    transportCostPaise,
    otherFinishingCostPaise,
    allocationMethod,
  });

  // 3. Validate payment (if any immediate payout recorded on receipt)
  const totalPayablePaise = stitchingChargePaise;
  const paidAmountPaise = rupeesToPaise(input.paidAmount);
  if (paidAmountPaise > totalPayablePaise) {
    throw new ApiError(
      400,
      `Paid amount (${formatPaiseINR(paidAmountPaise)}) cannot exceed receipt stitching charges (${formatPaiseINR(totalPayablePaise)})`
    );
  }
  if (paidAmountPaise > 0 && input.paymentMode === "CREDIT") {
    throw new ApiError(
      400,
      "Select Cash, UPI, Bank Transfer, or Cheque when recording an immediate payout"
    );
  }

  // 4. Update ProductVariant sellable stock + costPricePaise (GOOD ONLY) & defectiveStock (DEFECTIVE ONLY)
  const receiptItemsDocs: Array<{
    productVariantId: Types.ObjectId;
    sku: string;
    color: string;
    size: string;
    acceptedQty: number;
    rejectedQty: number;
    fabricCostPerPiecePaise: number;
    stitchingRatePerPiecePaise: number;
    overheadCostPerPiecePaise: number;
    unitCostPaise: number;
  }> = [];

  for (const line of costCalc.lines) {
    const targetVar = orderVarMap.get(line.productVariantId)!;
    const variant = await ProductVariant.findOne({
      _id: line.productVariantId,
      isDeleted: false,
    }).session(session);
    if (!variant) {
      throw new ApiError(404, `Variant ${targetVar.sku} not found`);
    }

    if (line.acceptedQty > 0) {
      const prevStock = variant.currentStock || 0;
      const nextStock = prevStock + line.acceptedQty;
      const newAvgCost =
        prevStock <= 0
          ? line.unitCostPaise
          : Math.round(
              (prevStock * variant.costPricePaise +
                line.acceptedQty * line.unitCostPaise) /
                nextStock
            );

      variant.currentStock = nextStock;
      variant.costPricePaise = newAvgCost;
      variant.updatedBy = actorId;
      targetVar.receivedQty = (targetVar.receivedQty ?? 0) + line.acceptedQty;

      await StockMovement.create(
        [
          {
            itemType: "FINISHED_GOOD",
            stockBucket: "SELLABLE",
            productStyleId: order.productStyleId,
            productVariantId: variant._id,
            color: variant.color,
            size: variant.size,
            skuLabel: variant.sku,
            movementType: "JOB_RECEIVE",
            quantityDelta: line.acceptedQty,
            balanceAfter: nextStock,
            unit: "PIECE",
            unitCostPaise: line.unitCostPaise,
            totalValuePaise: line.acceptedQty * line.unitCostPaise,
            referenceType: "PRODUCTION_RECEIPT",
            referenceId: preReceiptId,
            referenceNumber: receiptNumber,
            notes: `Stitched good shirts received from ${worker.name} (${order.challanNumber})`,
            createdBy: actorId,
            createdByName: actor.name,
          },
        ],
        { session }
      );
    }

    if (line.rejectedQty > 0) {
      const nextDefective = (variant.defectiveStock ?? 0) + line.rejectedQty;
      variant.defectiveStock = nextDefective;
      variant.updatedBy = actorId;
      targetVar.rejectedQty = (targetVar.rejectedQty ?? 0) + line.rejectedQty;

      await StockMovement.create(
        [
          {
            itemType: "FINISHED_GOOD",
            stockBucket: "DEFECTIVE",
            productStyleId: order.productStyleId,
            productVariantId: variant._id,
            color: variant.color,
            size: variant.size,
            skuLabel: variant.sku,
            movementType: "JOB_DEFECTIVE",
            quantityDelta: line.rejectedQty,
            balanceAfter: nextDefective,
            unit: "PIECE",
            unitCostPaise: 0,
            totalValuePaise: 0,
            referenceType: "PRODUCTION_RECEIPT",
            referenceId: preReceiptId,
            referenceNumber: receiptNumber,
            notes: `Defective / rejected shirts logged separately from ${order.challanNumber}`,
            createdBy: actorId,
            createdByName: actor.name,
          },
        ],
        { session }
      );
    }

    await variant.save({ session });

    receiptItemsDocs.push({
      productVariantId: variant._id,
      sku: variant.sku,
      color: variant.color,
      size: variant.size,
      acceptedQty: line.acceptedQty,
      rejectedQty: line.rejectedQty,
      fabricCostPerPiecePaise: line.fabricCostPerPiecePaise,
      stitchingRatePerPiecePaise: line.stitchingRatePerPiecePaise,
      overheadCostPerPiecePaise: line.overheadCostPerPiecePaise,
      unitCostPaise: line.unitCostPaise,
    });
  }

  // 5. Create ProductionReceipt document
  const balancePayablePaise = totalPayablePaise - paidAmountPaise;
  const [createdReceipt] = await ProductionReceipt.create(
    [
      {
        _id: preReceiptId,
        receiptNumber,
        jobWorkOrderId: order._id,
        challanNumber: order.challanNumber,
        jobWorkerId: worker._id,
        jobWorkerName: worker.name,
        productStyleId: order.productStyleId,
        receiptDate,
        items: receiptItemsDocs,
        totalAcceptedPieces: costCalc.totalAcceptedPieces,
        totalRejectedPieces: costCalc.totalRejectedPieces,
        fabricConsumedCostPaise: costCalc.fabricConsumedCostPaise,
        accessoriesCostPaise: costCalc.totalAccessoriesCostPaise,
        stitchingChargePaise: costCalc.stitchingCostPaise,
        packagingCostPaise: costCalc.packagingCostPaise,
        transportCostPaise: costCalc.transportCostPaise,
        otherFinishingCostPaise: costCalc.otherFinishingCostPaise,
        totalBatchCostPaise: costCalc.totalBatchCostPaise,
        allocatedCostPerGoodShirtPaise: costCalc.allocatedCostPerGoodShirtPaise,
        allocationMethod,
        wastageQuantity: round2(input.wastageQuantity || 0),
        wastageNotes: input.wastageNotes.trim(),
        unusedMaterialsReturned: unusedMaterialsReturnedDocs,
        totalReturnedMaterialValuePaise,
        totalPayablePaise,
        paidAmountPaise,
        balancePayablePaise,
        paymentMode: input.paymentMode,
        paymentReferenceNo: input.paymentReferenceNo.trim(),
        status: "POSTED",
        notes: input.notes.trim(),
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  // 6. Update JobWorkOrder accumulators & status
  order.allocatedFabricCostPaise =
    (order.allocatedFabricCostPaise || 0) + costCalc.fabricConsumedCostPaise;
  order.allocatedAccessoriesCostPaise =
    (order.allocatedAccessoriesCostPaise || 0) +
    costCalc.batchAccessoriesAllocatedPaise;
  order.allocatedMaterialCostPaise =
    order.allocatedFabricCostPaise + order.allocatedAccessoriesCostPaise;
  order.totalStitchingBilledPaise =
    (order.totalStitchingBilledPaise || 0) + costCalc.stitchingCostPaise;
  order.totalExtraExpensePaise =
    (order.totalExtraExpensePaise || 0) +
    costCalc.packagingCostPaise +
    costCalc.transportCostPaise +
    costCalc.otherFinishingCostPaise +
    receiptAccessoriesCostPaise;
  order.totalBatchProductionCostPaise =
    (order.totalBatchProductionCostPaise || 0) + costCalc.totalBatchCostPaise;
  order.status = isClosingBatch ? "COMPLETED" : "PARTIAL_RECEIVED";
  await order.save({ session });

  // 7. Post Stitching Charges & Optional Payout to Job Worker / Supplier Ledger
  if (totalPayablePaise > 0) {
    worker.totalBilledPaise += totalPayablePaise;
    const balanceAfterCharge =
      worker.openingBalancePaise +
      worker.totalBilledPaise -
      worker.totalPaidPaise;
    worker.outstandingPayablePaise = balanceAfterCharge;

    await SupplierLedgerEntry.create(
      [
        {
          supplierId: worker._id,
          entryDate: receiptDate,
          entryType: "JOB_WORK_CHARGE",
          creditPaise: totalPayablePaise,
          debitPaise: 0,
          runningBalancePaise: balanceAfterCharge,
          referenceType: "PRODUCTION_RECEIPT",
          referenceId: createdReceipt._id,
          referenceNumber: receiptNumber,
          description: `Stitching charges ${receiptNumber} (${order.challanNumber} • ${costCalc.totalAcceptedPieces} good pcs)`,
          createdBy: actorId,
        },
      ],
      { session }
    );
  }

  if (paidAmountPaise > 0) {
    const paymentNumber = await getNextSequence(
      "SUPPLIER_PAYMENT",
      settings.paymentPrefix || "PAY",
      session
    );
    const mode = input.paymentMode as
      | "CASH"
      | "UPI"
      | "BANK_TRANSFER"
      | "CHEQUE";

    const [paymentDoc] = await SupplierPayment.create(
      [
        {
          paymentNumber,
          supplierId: worker._id,
          supplierName: worker.name,
          paymentDate: receiptDate,
          amountPaise: paidAmountPaise,
          paymentMode: mode,
          referenceNo: input.paymentReferenceNo.trim(),
          allocations: [],
          productionAllocations: [
            {
              productionReceiptId: createdReceipt._id,
              receiptNumber,
              allocatedPaise: paidAmountPaise,
            },
          ],
          unallocatedPaise: 0,
          isAtPurchase: false,
          status: "POSTED",
          notes: `Paid with receipt ${receiptNumber}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );

    worker.totalPaidPaise += paidAmountPaise;
    worker.outstandingPayablePaise =
      worker.openingBalancePaise +
      worker.totalBilledPaise -
      worker.totalPaidPaise;

    const modeLabel = mode.replaceAll("_", " ");
    const refPart = input.paymentReferenceNo.trim()
      ? ` • Ref: ${input.paymentReferenceNo.trim()}`
      : "";

    await SupplierLedgerEntry.create(
      [
        {
          supplierId: worker._id,
          entryDate: receiptDate,
          entryType: "SUPPLIER_PAYMENT",
          creditPaise: 0,
          debitPaise: paidAmountPaise,
          runningBalancePaise: worker.outstandingPayablePaise,
          paymentMode: mode,
          referenceType: "PAYMENT_OUT",
          referenceId: paymentDoc._id,
          referenceNumber: paymentNumber,
          description: `Payment ${paymentNumber} (${modeLabel}) for ${receiptNumber}${refPart}`,
          createdBy: actorId,
        },
      ],
      { session }
    );
  }

  if (totalPayablePaise > 0 || paidAmountPaise > 0) {
    worker.updatedBy = actorId;
    await worker.save({ session });
  }

  await recordAuditLog(
    {
      actor,
      action: "PRODUCTION_RECEIPT_POSTED",
      entityType: "PRODUCTION_RECEIPT",
      entityId: createdReceipt._id.toString(),
      entityLabel: receiptNumber,
      summary: `Received ${costCalc.totalAcceptedPieces} good + ${costCalc.totalRejectedPieces} defective shirts on ${order.challanNumber} (${receiptNumber}) • Unit cost ${formatPaiseINR(costCalc.allocatedCostPerGoodShirtPaise)}`,
      metadata: {
        jobWorkOrderId: order._id.toString(),
        challanNumber: order.challanNumber,
        acceptedPieces: costCalc.totalAcceptedPieces,
        rejectedPieces: costCalc.totalRejectedPieces,
        totalBatchCostPaise: costCalc.totalBatchCostPaise,
        stitchingChargePaise: costCalc.stitchingCostPaise,
        unusedReturnedValuePaise: totalReturnedMaterialValuePaise,
        orderStatusAfter: order.status,
      },
    },
    session
  );

  return {
    order: serializeJobWorkOrder(order as IJobWorkOrder),
    receipt: serializeProductionReceipt(createdReceipt as IProductionReceipt),
  };
}
