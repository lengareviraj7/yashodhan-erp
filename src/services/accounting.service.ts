import { hasPermission } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/errors";
import { compareShirtSizes } from "@/lib/domain/product-pricing";
import { formatDate, round2 } from "@/lib/format";
import {
  EXPENSE_CATEGORY_ITEMS,
  buildCsvDocument,
  getExpenseCategoryLabel,
  normalizeExpenseCategory,
  paiseToDecimalString,
  type AccountingDatePreset,
  type CanonicalExpenseCategory,
  type ReportExportType,
  type SalesGranularity,
} from "@/lib/accounting/constants";
import {
  buildDateMatch,
  resolveAccountingDateRange,
  type ResolvedAccountingDateRange,
} from "@/lib/accounting/date-ranges";
import { getShopSettings } from "@/models/ShopSettings";
import { SalesInvoice } from "@/models/SalesInvoice";
import { SalesReturn } from "@/models/SalesReturn";
import { Expense } from "@/models/Expense";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { RawMaterial } from "@/models/RawMaterial";
import { Customer } from "@/models/Customer";
import { Supplier } from "@/models/Supplier";
import { FabricPurchase } from "@/models/FabricPurchase";
import { ProductionReceipt } from "@/models/ProductionReceipt";
import { SupplierPayment } from "@/models/SupplierPayment";
import { PaymentReceipt } from "@/models/PaymentReceipt";
import type { UserRole } from "@/types/next-auth";

export interface ProfitAndLossSummaryDTO {
  invoiceCount: number;
  returnCount: number;
  totalPiecesSold: number;
  totalPiecesReturned: number;
  netPiecesSold: number;
  grossSalesExclGstPaise: number;
  salesDiscountsExclGstPaise: number;
  salesReturnsExclGstPaise: number;
  netSalesPaise: number;
  gstCollectedPaise: number;
  gstReversedOnReturnsPaise: number;
  netGstLiabilityPaise: number;
  cogsSoldPaise: number;
  restockedReturnedCogsPaise: number;
  damagedReturnedCogsPaise: number;
  netCogsPaise: number;
  grossProfitPaise: number;
  grossMarginPct: number;
  operatingExpensesPaise: number;
  expenseVoucherCount: number;
  netProfitPaise: number;
  netMarginPct: number;
  expenseByCategory: Array<{
    category: CanonicalExpenseCategory;
    label: string;
    amountPaise: number;
    voucherCount: number;
    sharePct: number;
  }>;
  accountingReconciliation: {
    fabricPurchasesSubtotalPaise: number;
    fabricPurchasesTotalPaise: number;
    fabricPurchasesCount: number;
    productionCostCapitalizedPaise: number;
    productionPiecesAccepted: number;
    productionReceiptsCount: number;
    supplierPaymentsOutflowPaise: number;
    supplierPaymentsCount: number;
    customerCollectionsInflowPaise: number;
    customerReceiptsCount: number;
  };
}

export interface DashboardFinancialCardsDTO {
  dateRange: {
    preset: AccountingDatePreset;
    fromDateStr: string;
    toDateStr: string;
    label: string;
  };
  permissions: {
    canViewSales: boolean;
    canViewProfit: boolean;
    canViewExpenses: boolean;
    canViewCustomerOutstanding: boolean;
    canViewSupplierOutstanding: boolean;
    canViewInventoryCost: boolean;
    canViewReports: boolean;
  };
  totalSalesPaise: number | null;
  grossSalesExclGstPaise: number | null;
  salesDiscountsPaise: number | null;
  salesReturnsPaise: number | null;
  gstCollectedPaise: number | null;
  invoiceCount: number | null;
  totalCogsPaise: number | null;
  grossProfitPaise: number | null;
  grossMarginPct: number | null;
  totalExpensesPaise: number | null;
  expenseCount: number | null;
  netProfitPaise: number | null;
  netMarginPct: number | null;
  customerOutstandingPaise: number | null;
  pendingCustomersCount: number | null;
  supplierOutstandingPaise: number | null;
  pendingSuppliersCount: number | null;
  inventoryValuation: {
    totalCostPaise: number | null;
    finishedGoodsSellableCostPaise: number | null;
    finishedGoodsDefectiveCostPaise: number | null;
    rawMaterialsCostPaise: number | null;
    finishedGoodsWholesalePaise: number;
    totalFinishedPieces: number;
    defectivePieces: number;
    rawMaterialCount: number | null;
  };
}

export interface SalesTrendRowDTO {
  bucketKey: string;
  label: string;
  invoiceCount: number;
  returnCount: number;
  piecesSold: number;
  piecesReturned: number;
  netPieces: number;
  grossSalesExclGstPaise: number;
  discountsExclGstPaise: number;
  returnsExclGstPaise: number;
  netSalesPaise: number;
  netGstPaise: number;
  netCogsPaise?: number;
  grossProfitPaise?: number;
  grossMarginPct?: number;
}

export interface ProductSalesRowDTO {
  productStyleId: string;
  styleCode: string;
  productName: string;
  piecesSold: number;
  piecesReturned: number;
  netPieces: number;
  netSalesPaise: number;
  sharePct: number;
  netCogsPaise?: number;
  grossProfitPaise?: number;
  grossMarginPct?: number;
}

export interface SizeSalesRowDTO {
  size: string;
  piecesSold: number;
  piecesReturned: number;
  netPieces: number;
  netSalesPaise: number;
  sharePct: number;
  avgRatePerPiecePaise: number;
}

export interface ColorSalesRowDTO {
  color: string;
  piecesSold: number;
  piecesReturned: number;
  netPieces: number;
  netSalesPaise: number;
  sharePct: number;
  netCogsPaise?: number;
  grossProfitPaise?: number;
}

export interface CustomerSalesRowDTO {
  customerId: string;
  shopName: string;
  village: string;
  city: string;
  invoiceCount: number;
  piecesSold: number;
  netPieces: number;
  netSalesPaise: number;
  grossBilledInclGstPaise: number;
  currentOutstandingPaise: number;
}

export interface InventoryValuationRowDTO {
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  sku: string;
  sellableStock: number;
  defectiveStock: number;
  costPricePaise?: number;
  wholesaleRatePaise: number;
  sellableCostValuePaise?: number;
  defectiveCostValuePaise?: number;
  wholesaleValuePaise: number;
}

export interface RawMaterialValuationRowDTO {
  rawMaterialId: string;
  code: string;
  name: string;
  materialType: string;
  color: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  avgCostPerUnitPaise?: number;
  stockValuePaise?: number;
}

export interface ProductionCostRowDTO {
  receiptId: string;
  receiptNumber: string;
  receiptDate: string;
  challanNumber: string;
  jobWorkerName: string;
  styleCode: string;
  productName: string;
  acceptedPieces: number;
  rejectedPieces: number;
  fabricConsumedCostPaise: number;
  accessoriesCostPaise: number;
  stitchingChargePaise: number;
  overheadsCostPaise: number;
  totalBatchCostPaise: number;
  costPerShirtPaise: number;
}

export interface SupplierPayableRowDTO {
  supplierId: string;
  name: string;
  partyType: string;
  city: string;
  phone: string;
  openingBalancePaise: number;
  totalBilledPaise: number;
  totalPaidPaise: number;
  outstandingPayablePaise: number;
}

export interface CustomerReceivableRowDTO {
  customerId: string;
  customerCode: string;
  shopName: string;
  ownerName: string;
  village: string;
  phone: string;
  totalInvoicedPaise: number;
  totalPaidPaise: number;
  totalReturnedPaise: number;
  outstandingBalancePaise: number;
  overdueAmountPaise: number;
  bucket0To15Paise: number;
  bucket16To30Paise: number;
  bucket31To60Paise: number;
  bucketOver60Paise: number;
}

export interface BusinessReportsDTO {
  dateRange: {
    preset: AccountingDatePreset;
    fromDateStr: string;
    toDateStr: string;
    label: string;
  };
  granularity: SalesGranularity;
  permissions: {
    profitAccess: boolean;
    costAccess: boolean;
    suppliersAccess: boolean;
    outstandingAccess: boolean;
    expensesAccess: boolean;
  };
  pnl: ProfitAndLossSummaryDTO | null;
  salesSummary: {
    invoiceCount: number;
    returnCount: number;
    totalPiecesSold: number;
    totalPiecesReturned: number;
    netPiecesSold: number;
    grossSalesExclGstPaise: number;
    salesDiscountsExclGstPaise: number;
    salesReturnsExclGstPaise: number;
    netSalesPaise: number;
    netGstLiabilityPaise: number;
    operatingExpensesPaise: number | null;
  };
  salesTrends: SalesTrendRowDTO[];
  productSales: ProductSalesRowDTO[];
  sizeSales: SizeSalesRowDTO[];
  colorSales: ColorSalesRowDTO[];
  customerSales: CustomerSalesRowDTO[];
  expenseBreakdown: Array<{
    category: CanonicalExpenseCategory;
    label: string;
    voucherCount: number;
    amountPaise: number;
    gstAmountPaise: number;
    totalAmountPaise: number;
    sharePct: number;
  }>;
  inventoryValuation: {
    summary: {
      totalSellablePieces: number;
      totalDefectivePieces: number;
      finishedWholesaleValuePaise: number;
      finishedSellableCostValuePaise?: number;
      finishedDefectiveCostValuePaise?: number;
      rawMaterialCostValuePaise?: number;
      totalInventoryCostValuePaise?: number;
    };
    finishedVariants: InventoryValuationRowDTO[];
    rawMaterials: RawMaterialValuationRowDTO[];
  };
  productionCost: {
    accessible: boolean;
    summary: {
      batchCount: number;
      totalAcceptedPieces: number;
      totalRejectedPieces: number;
      totalFabricCostPaise: number;
      totalStitchingCostPaise: number;
      totalOverheadsCostPaise: number;
      totalBatchCostPaise: number;
      weightedAvgCostPerShirtPaise: number;
    } | null;
    rows: ProductionCostRowDTO[];
  };
  supplierPayables: {
    accessible: boolean;
    totalPayablePaise: number;
    totalBilledPaise: number;
    totalPaidPaise: number;
    rows: SupplierPayableRowDTO[];
  };
  customerReceivables: {
    accessible: boolean;
    totalReceivablePaise: number;
    totalOverduePaise: number;
    rows: CustomerReceivableRowDTO[];
  };
}

interface InvoiceAccountingSplit {
  grossExclGstPaise: number;
  discountExclGstPaise: number;
  netBeforeReturnsExclGstPaise: number;
  gstPaise: number;
  cogsPaise: number;
}

function splitInvoiceExclGst(inv: {
  taxMode?: string;
  grossAmountPaise?: number;
  discountPaise?: number;
  subtotalTaxablePaise: number;
  totalGstPaise: number;
  totalCogsPaise?: number;
}): InvoiceAccountingSplit {
  const taxable = inv.subtotalTaxablePaise ?? 0;
  const rawDiscount = inv.discountPaise ?? 0;
  const rawGross = inv.grossAmountPaise ?? 0;

  if (inv.taxMode === "INCLUSIVE") {
    const netIncl = Math.max(0, (rawGross > 0 ? rawGross : taxable + rawDiscount) - rawDiscount);
    const discountExclGstPaise =
      rawDiscount > 0 && netIncl > 0
        ? Math.round((rawDiscount * taxable) / netIncl)
        : 0;
    return {
      grossExclGstPaise: taxable + discountExclGstPaise,
      discountExclGstPaise,
      netBeforeReturnsExclGstPaise: taxable,
      gstPaise: inv.totalGstPaise ?? 0,
      cogsPaise: inv.totalCogsPaise ?? 0,
    };
  }

  const grossExclGstPaise =
    rawGross >= taxable + rawDiscount && rawGross > 0
      ? rawGross
      : taxable + rawDiscount;
  return {
    grossExclGstPaise,
    discountExclGstPaise: Math.max(0, grossExclGstPaise - taxable),
    netBeforeReturnsExclGstPaise: taxable,
    gstPaise: inv.totalGstPaise ?? 0,
    cogsPaise: inv.totalCogsPaise ?? 0,
  };
}

function allocateTaxableAcrossSetBreakdown(
  totalTaxablePaise: number,
  breakdown: Array<{
    size: string;
    totalQty: number;
    ratePerPiecePaise: number;
    costPerPiecePaise: number;
  }>
): number[] {
  if (breakdown.length === 0) return [];
  const weights = breakdown.map((b) =>
    Math.max(1, b.totalQty * Math.max(1, b.ratePerPiecePaise))
  );
  const weightSum = weights.reduce((s, w) => s + w, 0);
  if (weightSum <= 0) return breakdown.map(() => 0);

  let remaining = totalTaxablePaise;
  return breakdown.map((_, idx) => {
    if (idx === breakdown.length - 1) return remaining;
    const share = Math.round((totalTaxablePaise * weights[idx]) / weightSum);
    const clamped = Math.min(remaining, Math.max(0, share));
    remaining -= clamped;
    return clamped;
  });
}

function formatTrendBucket(
  date: Date,
  granularity: SalesGranularity
): { key: string; label: string } {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth(); // 0..11
  const d = date.getUTCDate();

  if (granularity === "DAILY") {
    const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
    return { key, label };
  }

  if (granularity === "WEEKLY") {
    const dayOfWeek = date.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(Date.UTC(y, m, d + diffToMonday));
    const key = monday.toISOString().slice(0, 10);
    const shortMon = new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    }).format(monday);
    return { key, label: `Wk of ${shortMon}` };
  }

  if (granularity === "MONTHLY") {
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m, 1)));
    return { key, label };
  }

  // YEARLY
  const key = String(y);
  return { key, label: String(y) };
}

export async function getDashboardFinancialSnapshot(params: {
  role: UserRole;
  preset?: string | null;
  from?: string | null;
  to?: string | null;
}): Promise<DashboardFinancialCardsDTO> {
  const { role } = params;
  const resolvedRange = resolveAccountingDateRange({
    preset: params.preset,
    from: params.from,
    to: params.to,
    defaultPreset: "THIS_MONTH",
  });
  const dateMatch = buildDateMatch(resolvedRange);

  const canViewSales =
    hasPermission(role, "billing:view") || hasPermission(role, "reports:view");
  const canViewProfit = hasPermission(role, "reports:profit");
  const canViewExpenses = hasPermission(role, "expenses:view");
  const canViewCustomerOutstanding = hasPermission(role, "outstanding:view");
  const canViewSupplierOutstanding = hasPermission(role, "suppliers:view");
  const canViewInventoryCost = hasPermission(role, "products:cost");
  const canViewRawMaterials = hasPermission(role, "rawMaterials:view");
  const canViewReports = hasPermission(role, "reports:view");

  const invoiceQuery: Record<string, unknown> = { status: "ISSUED" };
  const returnQuery: Record<string, unknown> = { status: "POSTED" };
  const expenseQuery: Record<string, unknown> = { status: "POSTED" };
  if (dateMatch) {
    invoiceQuery.invoiceDate = dateMatch;
    returnQuery.returnDate = dateMatch;
    expenseQuery.expenseDate = dateMatch;
  }

  const [
    invoices,
    returns,
    expenseAgg,
    customerAgg,
    supplierAgg,
    variantAgg,
    rawMaterialAgg,
  ] = await Promise.all([
    canViewSales || canViewProfit
      ? SalesInvoice.find(invoiceQuery)
          .select(
            "taxMode grossAmountPaise discountPaise subtotalTaxablePaise totalGstPaise totalCogsPaise"
          )
          .lean()
      : Promise.resolve([]),
    canViewSales || canViewProfit
      ? SalesReturn.find(returnQuery)
          .select("subtotalTaxablePaise totalGstPaise items")
          .lean()
      : Promise.resolve([]),
    canViewExpenses || canViewProfit
      ? Expense.aggregate<{ totalAmountPaise: number; count: number }>([
          { $match: expenseQuery },
          {
            $group: {
              _id: null,
              totalAmountPaise: { $sum: "$amountPaise" },
              count: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
    canViewCustomerOutstanding
      ? Customer.aggregate<{ totalOutstanding: number; pendingCount: number }>([
          { $match: { isDeleted: false, outstandingBalancePaise: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              totalOutstanding: { $sum: "$outstandingBalancePaise" },
              pendingCount: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
    canViewSupplierOutstanding
      ? Supplier.aggregate<{ totalPayable: number; pendingCount: number }>([
          { $match: { isDeleted: false, outstandingPayablePaise: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              totalPayable: { $sum: "$outstandingPayablePaise" },
              pendingCount: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
    ProductVariant.aggregate<{
      totalPieces: number;
      defectivePieces: number;
      wholesaleValuePaise: number;
      sellableCostValuePaise: number;
      defectiveCostValuePaise: number;
    }>([
      { $match: { isDeleted: false, isActive: true } },
      {
        $group: {
          _id: null,
          totalPieces: { $sum: "$currentStock" },
          defectivePieces: { $sum: { $ifNull: ["$defectiveStock", 0] } },
          wholesaleValuePaise: {
            $sum: { $multiply: ["$currentStock", "$wholesaleRatePaise"] },
          },
          sellableCostValuePaise: {
            $sum: { $multiply: ["$currentStock", "$costPricePaise"] },
          },
          defectiveCostValuePaise: {
            $sum: {
              $multiply: [{ $ifNull: ["$defectiveStock", 0] }, "$costPricePaise"],
            },
          },
        },
      },
    ]),
    canViewRawMaterials || canViewInventoryCost
      ? RawMaterial.aggregate<{
          totalValuePaise: number;
          itemCount: number;
        }>([
          { $match: { isDeleted: false, isActive: true } },
          {
            $group: {
              _id: null,
              totalValuePaise: {
                $sum: {
                  $round: [
                    { $multiply: ["$currentStock", "$avgCostPerUnitPaise"] },
                    0,
                  ],
                },
              },
              itemCount: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
  ]);

  let grossSalesExclGstPaise = 0;
  let salesDiscountsPaise = 0;
  let gstCollectedPaise = 0;
  let cogsSoldPaise = 0;

  for (const inv of invoices) {
    const split = splitInvoiceExclGst(inv);
    grossSalesExclGstPaise += split.grossExclGstPaise;
    salesDiscountsPaise += split.discountExclGstPaise;
    gstCollectedPaise += split.gstPaise;
    cogsSoldPaise += split.cogsPaise;
  }

  let salesReturnsPaise = 0;
  let restockedReturnedCogsPaise = 0;
  let gstReversedPaise = 0;

  for (const ret of returns) {
    salesReturnsPaise += ret.subtotalTaxablePaise ?? 0;
    gstReversedPaise += ret.totalGstPaise ?? 0;
    for (const item of ret.items ?? []) {
      if (item.restockable !== false) {
        restockedReturnedCogsPaise +=
          (item.returnedQty ?? 0) * (item.costPerPiecePaise ?? 0);
      }
    }
  }

  const netSalesPaise =
    grossSalesExclGstPaise - salesDiscountsPaise - salesReturnsPaise;
  const netCogsPaise = Math.max(0, cogsSoldPaise - restockedReturnedCogsPaise);
  const grossProfitPaise = netSalesPaise - netCogsPaise;
  const operatingExpensesPaise = expenseAgg[0]?.totalAmountPaise ?? 0;
  const expenseCount = expenseAgg[0]?.count ?? 0;
  const netProfitPaise = grossProfitPaise - operatingExpensesPaise;

  const vSummary = variantAgg[0] ?? {
    totalPieces: 0,
    defectivePieces: 0,
    wholesaleValuePaise: 0,
    sellableCostValuePaise: 0,
    defectiveCostValuePaise: 0,
  };
  const rmSummary = rawMaterialAgg[0] ?? { totalValuePaise: 0, itemCount: 0 };
  const totalCostPaise =
    vSummary.sellableCostValuePaise +
    vSummary.defectiveCostValuePaise +
    rmSummary.totalValuePaise;

  return {
    dateRange: {
      preset: resolvedRange.preset,
      fromDateStr: resolvedRange.fromDateStr,
      toDateStr: resolvedRange.toDateStr,
      label: resolvedRange.label,
    },
    permissions: {
      canViewSales,
      canViewProfit,
      canViewExpenses,
      canViewCustomerOutstanding,
      canViewSupplierOutstanding,
      canViewInventoryCost,
      canViewReports,
    },
    totalSalesPaise: canViewSales ? netSalesPaise : null,
    grossSalesExclGstPaise: canViewSales ? grossSalesExclGstPaise : null,
    salesDiscountsPaise: canViewSales ? salesDiscountsPaise : null,
    salesReturnsPaise: canViewSales ? salesReturnsPaise : null,
    gstCollectedPaise: canViewSales
      ? Math.max(0, gstCollectedPaise - gstReversedPaise)
      : null,
    invoiceCount: canViewSales ? invoices.length : null,
    totalCogsPaise: canViewProfit ? netCogsPaise : null,
    grossProfitPaise: canViewProfit ? grossProfitPaise : null,
    grossMarginPct: canViewProfit
      ? netSalesPaise > 0
        ? round2((grossProfitPaise / netSalesPaise) * 100)
        : 0
      : null,
    totalExpensesPaise: canViewExpenses ? operatingExpensesPaise : null,
    expenseCount: canViewExpenses ? expenseCount : null,
    netProfitPaise: canViewProfit ? netProfitPaise : null,
    netMarginPct: canViewProfit
      ? netSalesPaise > 0
        ? round2((netProfitPaise / netSalesPaise) * 100)
        : 0
      : null,
    customerOutstandingPaise: canViewCustomerOutstanding
      ? customerAgg[0]?.totalOutstanding ?? 0
      : null,
    pendingCustomersCount: canViewCustomerOutstanding
      ? customerAgg[0]?.pendingCount ?? 0
      : null,
    supplierOutstandingPaise: canViewSupplierOutstanding
      ? supplierAgg[0]?.totalPayable ?? 0
      : null,
    pendingSuppliersCount: canViewSupplierOutstanding
      ? supplierAgg[0]?.pendingCount ?? 0
      : null,
    inventoryValuation: {
      totalCostPaise: canViewInventoryCost ? totalCostPaise : null,
      finishedGoodsSellableCostPaise: canViewInventoryCost
        ? vSummary.sellableCostValuePaise
        : null,
      finishedGoodsDefectiveCostPaise: canViewInventoryCost
        ? vSummary.defectiveCostValuePaise
        : null,
      rawMaterialsCostPaise: canViewInventoryCost
        ? rmSummary.totalValuePaise
        : null,
      finishedGoodsWholesalePaise: vSummary.wholesaleValuePaise,
      totalFinishedPieces: vSummary.totalPieces,
      defectivePieces: vSummary.defectivePieces,
      rawMaterialCount:
        canViewRawMaterials || canViewInventoryCost ? rmSummary.itemCount : null,
    },
  };
}

export async function generateBusinessReports(params: {
  role: UserRole;
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  granularity?: string | null;
}): Promise<BusinessReportsDTO> {
  const { role } = params;
  if (!hasPermission(role, "reports:view")) {
    throw new ApiError(403, "You do not have permission to view reports");
  }

  const profitAccess = hasPermission(role, "reports:profit");
  const costAccess = hasPermission(role, "products:cost");
  const suppliersAccess = hasPermission(role, "suppliers:view");
  const outstandingAccess = hasPermission(role, "outstanding:view");
  const expensesAccess = hasPermission(role, "expenses:view");

  const rawGran = (params.granularity || "DAILY").trim().toUpperCase();
  const granularity: SalesGranularity =
    rawGran === "WEEKLY" || rawGran === "MONTHLY" || rawGran === "YEARLY"
      ? rawGran
      : "DAILY";

  const resolvedRange: ResolvedAccountingDateRange = resolveAccountingDateRange({
    preset: params.preset,
    from: params.from,
    to: params.to,
    defaultPreset: "THIS_MONTH",
  });
  const dateMatch = buildDateMatch(resolvedRange);

  const invoiceQuery: Record<string, unknown> = { status: "ISSUED" };
  const returnQuery: Record<string, unknown> = { status: "POSTED" };
  const expenseQuery: Record<string, unknown> = { status: "POSTED" };
  const purchaseQuery: Record<string, unknown> = { status: "POSTED" };
  const productionQuery: Record<string, unknown> = { status: "POSTED" };
  const supplierPaymentQuery: Record<string, unknown> = { status: "POSTED" };
  const paymentReceiptQuery: Record<string, unknown> = { status: "POSTED" };

  if (dateMatch) {
    invoiceQuery.invoiceDate = dateMatch;
    returnQuery.returnDate = dateMatch;
    expenseQuery.expenseDate = dateMatch;
    purchaseQuery.purchaseDate = dateMatch;
    productionQuery.receiptDate = dateMatch;
    supplierPaymentQuery.paymentDate = dateMatch;
    paymentReceiptQuery.receiptDate = dateMatch;
  }

  const [
    settings,
    invoices,
    returns,
    expenses,
    fabricPurchases,
    productionReceipts,
    supplierPayments,
    customerReceipts,
    styles,
    variants,
    rawMaterials,
    customers,
    suppliers,
    unpaidInvoices,
  ] = await Promise.all([
    getShopSettings(),
    SalesInvoice.find(invoiceQuery).sort({ invoiceDate: 1 }).lean(),
    SalesReturn.find(returnQuery).sort({ returnDate: 1 }).lean(),
    expensesAccess || profitAccess
      ? Expense.find(expenseQuery)
          .select("category amountPaise gstAmountPaise totalAmountPaise")
          .lean()
      : Promise.resolve([]),
    profitAccess
      ? FabricPurchase.find(purchaseQuery)
          .select("subtotalTaxablePaise grandTotalPaise")
          .lean()
      : Promise.resolve([]),
    costAccess || profitAccess
      ? ProductionReceipt.find(productionQuery)
          .sort({ receiptDate: -1 })
          .lean()
      : Promise.resolve([]),
    profitAccess
      ? SupplierPayment.find(supplierPaymentQuery).select("amountPaise").lean()
      : Promise.resolve([]),
    profitAccess
      ? PaymentReceipt.find(paymentReceiptQuery).select("amountPaise").lean()
      : Promise.resolve([]),
    ProductStyle.find({ isDeleted: false })
      .select("styleCode name")
      .lean(),
    ProductVariant.find({ isDeleted: false, isActive: true })
      .sort({ sku: 1 })
      .lean(),
    RawMaterial.find({ isDeleted: false, isActive: true })
      .sort({ code: 1 })
      .lean(),
    Customer.find({ isDeleted: false }).sort({ outstandingBalancePaise: -1, shopName: 1 }).lean(),
    suppliersAccess
      ? Supplier.find({ isDeleted: false })
          .sort({ outstandingPayablePaise: -1, name: 1 })
          .lean()
      : Promise.resolve([]),
    outstandingAccess
      ? SalesInvoice.find({
          status: "ISSUED",
          balanceDuePaise: { $gt: 0 },
        })
          .select("customerId invoiceDate dueDate balanceDuePaise")
          .lean()
      : Promise.resolve([]),
  ]);

  const styleMap = new Map(
    styles.map((s) => [
      s._id.toString(),
      { styleCode: s.styleCode, productName: s.name },
    ])
  );
  const variantMap = new Map(variants.map((v) => [v._id.toString(), v]));
  const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));

  // Accumulators
  let grossSalesExclGstPaise = 0;
  let salesDiscountsExclGstPaise = 0;
  let gstCollectedPaise = 0;
  let cogsSoldPaise = 0;
  let totalPiecesSold = 0;

  const trendMap = new Map<
    string,
    {
      bucketKey: string;
      label: string;
      invoiceCount: number;
      returnCount: number;
      piecesSold: number;
      piecesReturned: number;
      grossSalesExclGstPaise: number;
      discountsExclGstPaise: number;
      returnsExclGstPaise: number;
      netGstPaise: number;
      cogsSoldPaise: number;
      returnedCogsPaise: number;
    }
  >();

  const ensureTrendBucket = (date: Date) => {
    const { key, label } = formatTrendBucket(date, granularity);
    let b = trendMap.get(key);
    if (!b) {
      b = {
        bucketKey: key,
        label,
        invoiceCount: 0,
        returnCount: 0,
        piecesSold: 0,
        piecesReturned: 0,
        grossSalesExclGstPaise: 0,
        discountsExclGstPaise: 0,
        returnsExclGstPaise: 0,
        netGstPaise: 0,
        cogsSoldPaise: 0,
        returnedCogsPaise: 0,
      };
      trendMap.set(key, b);
    }
    return b;
  };

  const productMap = new Map<
    string,
    {
      productStyleId: string;
      styleCode: string;
      productName: string;
      piecesSold: number;
      piecesReturned: number;
      netSalesPaise: number;
      netCogsPaise: number;
    }
  >();
  const ensureProduct = (styleId: string, styleCode: string, productName: string) => {
    let row = productMap.get(styleId);
    if (!row) {
      row = {
        productStyleId: styleId,
        styleCode,
        productName,
        piecesSold: 0,
        piecesReturned: 0,
        netSalesPaise: 0,
        netCogsPaise: 0,
      };
      productMap.set(styleId, row);
    }
    return row;
  };

  const sizeMap = new Map<
    string,
    { size: string; piecesSold: number; piecesReturned: number; netSalesPaise: number }
  >();
  const ensureSize = (size: string) => {
    const clean = (size || "OTHER").trim().toUpperCase();
    let row = sizeMap.get(clean);
    if (!row) {
      row = { size: clean, piecesSold: 0, piecesReturned: 0, netSalesPaise: 0 };
      sizeMap.set(clean, row);
    }
    return row;
  };

  const colorMap = new Map<
    string,
    {
      color: string;
      piecesSold: number;
      piecesReturned: number;
      netSalesPaise: number;
      netCogsPaise: number;
    }
  >();
  const ensureColor = (color: string) => {
    const clean = (color || "Unspecified").trim();
    const key = clean.toLowerCase();
    let row = colorMap.get(key);
    if (!row) {
      row = {
        color: clean,
        piecesSold: 0,
        piecesReturned: 0,
        netSalesPaise: 0,
        netCogsPaise: 0,
      };
      colorMap.set(key, row);
    }
    return row;
  };

  const customerSalesMap = new Map<
    string,
    {
      customerId: string;
      shopName: string;
      village: string;
      city: string;
      invoiceCount: number;
      piecesSold: number;
      piecesReturned: number;
      netSalesPaise: number;
      grossBilledInclGstPaise: number;
      currentOutstandingPaise: number;
    }
  >();
  const ensureCustomerSales = (
    customerId: string,
    fallbackName: string,
    fallbackVillage = "",
    fallbackCity = ""
  ) => {
    let row = customerSalesMap.get(customerId);
    if (!row) {
      const c = customerMap.get(customerId);
      row = {
        customerId,
        shopName: c?.shopName ?? fallbackName,
        village: c?.village ?? fallbackVillage,
        city: c?.city ?? fallbackCity,
        invoiceCount: 0,
        piecesSold: 0,
        piecesReturned: 0,
        netSalesPaise: 0,
        grossBilledInclGstPaise: 0,
        currentOutstandingPaise: c?.outstandingBalancePaise ?? 0,
      };
      customerSalesMap.set(customerId, row);
    }
    return row;
  };

  for (const inv of invoices) {
    const split = splitInvoiceExclGst(inv);
    grossSalesExclGstPaise += split.grossExclGstPaise;
    salesDiscountsExclGstPaise += split.discountExclGstPaise;
    gstCollectedPaise += split.gstPaise;
    cogsSoldPaise += split.cogsPaise;
    totalPiecesSold += inv.totalPieces ?? 0;

    const tb = ensureTrendBucket(inv.invoiceDate);
    tb.invoiceCount += 1;
    tb.piecesSold += inv.totalPieces ?? 0;
    tb.grossSalesExclGstPaise += split.grossExclGstPaise;
    tb.discountsExclGstPaise += split.discountExclGstPaise;
    tb.netGstPaise += split.gstPaise;
    tb.cogsSoldPaise += split.cogsPaise;

    const custRow = ensureCustomerSales(
      inv.customerId.toString(),
      inv.customerName,
      inv.customerVillage,
      inv.customerCity
    );
    custRow.invoiceCount += 1;
    custRow.piecesSold += inv.totalPieces ?? 0;
    custRow.netSalesPaise += inv.subtotalTaxablePaise ?? 0;
    custRow.grossBilledInclGstPaise += inv.grandTotalPaise ?? 0;

    for (const sLine of inv.sizeSetLines ?? []) {
      const styleId = sLine.productStyleId.toString();
      const prod = ensureProduct(styleId, sLine.styleCode, sLine.productName);
      prod.piecesSold += sLine.totalPieces;
      prod.netSalesPaise += sLine.taxableAmountPaise;

      const col = ensureColor(sLine.color);
      col.piecesSold += sLine.totalPieces;
      col.netSalesPaise += sLine.taxableAmountPaise;

      const breakdown = sLine.variantBreakdown ?? [];
      const allocs = allocateTaxableAcrossSetBreakdown(
        sLine.taxableAmountPaise,
        breakdown
      );
      let lineCogs = 0;
      breakdown.forEach((vb, idx) => {
        const cogs = (vb.totalQty ?? 0) * (vb.costPerPiecePaise ?? 0);
        lineCogs += cogs;
        const sz = ensureSize(vb.size);
        sz.piecesSold += vb.totalQty ?? 0;
        sz.netSalesPaise += allocs[idx] ?? 0;
      });
      prod.netCogsPaise += lineCogs;
      col.netCogsPaise += lineCogs;
    }

    for (const lLine of inv.looseLines ?? []) {
      const styleId = lLine.productStyleId.toString();
      const lineCogs = (lLine.quantity ?? 0) * (lLine.costPerPiecePaise ?? 0);
      const prod = ensureProduct(styleId, lLine.styleCode, lLine.productName);
      prod.piecesSold += lLine.quantity;
      prod.netSalesPaise += lLine.taxableAmountPaise;
      prod.netCogsPaise += lineCogs;

      const col = ensureColor(lLine.color);
      col.piecesSold += lLine.quantity;
      col.netSalesPaise += lLine.taxableAmountPaise;
      col.netCogsPaise += lineCogs;

      const sz = ensureSize(lLine.size);
      sz.piecesSold += lLine.quantity;
      sz.netSalesPaise += lLine.taxableAmountPaise;
    }
  }

  let salesReturnsExclGstPaise = 0;
  let gstReversedOnReturnsPaise = 0;
  let restockedReturnedCogsPaise = 0;
  let damagedReturnedCogsPaise = 0;
  let totalPiecesReturned = 0;

  for (const ret of returns) {
    const retTaxable = ret.subtotalTaxablePaise ?? 0;
    const retGst = ret.totalGstPaise ?? 0;
    const retPcs = ret.totalReturnedPieces ?? 0;

    salesReturnsExclGstPaise += retTaxable;
    gstReversedOnReturnsPaise += retGst;
    totalPiecesReturned += retPcs;

    const tb = ensureTrendBucket(ret.returnDate);
    tb.returnCount += 1;
    tb.piecesReturned += retPcs;
    tb.returnsExclGstPaise += retTaxable;
    tb.netGstPaise -= retGst;

    const custRow = ensureCustomerSales(
      ret.customerId.toString(),
      ret.customerName
    );
    custRow.piecesReturned += retPcs;
    custRow.netSalesPaise -= retTaxable;

    for (const item of ret.items ?? []) {
      const itemCogs = (item.returnedQty ?? 0) * (item.costPerPiecePaise ?? 0);
      if (item.restockable !== false) {
        restockedReturnedCogsPaise += itemCogs;
        tb.returnedCogsPaise += itemCogs;
      } else {
        damagedReturnedCogsPaise += itemCogs;
      }

      const v = variantMap.get(item.productVariantId.toString());
      const styleId = v ? v.productStyleId.toString() : `RET-${item.productName}`;
      const styleMeta = v ? styleMap.get(v.productStyleId.toString()) : undefined;
      const prod = ensureProduct(
        styleId,
        styleMeta?.styleCode ?? "-",
        styleMeta?.productName ?? item.productName
      );
      prod.piecesReturned += item.returnedQty;
      prod.netSalesPaise -= item.taxableAmountPaise;
      if (item.restockable !== false) {
        prod.netCogsPaise = Math.max(0, prod.netCogsPaise - itemCogs);
      }

      const col = ensureColor(item.color);
      col.piecesReturned += item.returnedQty;
      col.netSalesPaise -= item.taxableAmountPaise;
      if (item.restockable !== false) {
        col.netCogsPaise = Math.max(0, col.netCogsPaise - itemCogs);
      }

      const sz = ensureSize(item.size);
      sz.piecesReturned += item.returnedQty;
      sz.netSalesPaise -= item.taxableAmountPaise;
    }
  }

  const netSalesPaise =
    grossSalesExclGstPaise - salesDiscountsExclGstPaise - salesReturnsExclGstPaise;
  const netGstLiabilityPaise = gstCollectedPaise - gstReversedOnReturnsPaise;
  const netCogsPaise = Math.max(0, cogsSoldPaise - restockedReturnedCogsPaise);
  const grossProfitPaise = netSalesPaise - netCogsPaise;

  // Expenses breakdown
  const expBuckets = new Map<
    CanonicalExpenseCategory,
    { voucherCount: number; amountPaise: number; gstAmountPaise: number; totalAmountPaise: number }
  >();
  for (const cat of EXPENSE_CATEGORY_ITEMS) {
    expBuckets.set(cat.value, {
      voucherCount: 0,
      amountPaise: 0,
      gstAmountPaise: 0,
      totalAmountPaise: 0,
    });
  }

  let operatingExpensesPaise = 0;
  for (const e of expenses) {
    const cat = normalizeExpenseCategory(e.category);
    const bucket = expBuckets.get(cat)!;
    const amt = e.amountPaise ?? 0;
    const gst = e.gstAmountPaise ?? 0;
    const tot = e.totalAmountPaise ?? amt + gst;
    bucket.voucherCount += 1;
    bucket.amountPaise += amt;
    bucket.gstAmountPaise += gst;
    bucket.totalAmountPaise += tot;
    operatingExpensesPaise += amt;
  }

  const expenseBreakdown = EXPENSE_CATEGORY_ITEMS.map((cat) => {
    const b = expBuckets.get(cat.value)!;
    return {
      category: cat.value,
      label: cat.label,
      voucherCount: b.voucherCount,
      amountPaise: b.amountPaise,
      gstAmountPaise: b.gstAmountPaise,
      totalAmountPaise: b.totalAmountPaise,
      sharePct:
        operatingExpensesPaise > 0
          ? round2((b.amountPaise / operatingExpensesPaise) * 100)
          : 0,
    };
  });

  const netProfitPaise = grossProfitPaise - operatingExpensesPaise;

  const pnl: ProfitAndLossSummaryDTO | null = profitAccess
    ? {
        invoiceCount: invoices.length,
        returnCount: returns.length,
        totalPiecesSold,
        totalPiecesReturned,
        netPiecesSold: totalPiecesSold - totalPiecesReturned,
        grossSalesExclGstPaise,
        salesDiscountsExclGstPaise,
        salesReturnsExclGstPaise,
        netSalesPaise,
        gstCollectedPaise,
        gstReversedOnReturnsPaise,
        netGstLiabilityPaise,
        cogsSoldPaise,
        restockedReturnedCogsPaise,
        damagedReturnedCogsPaise,
        netCogsPaise,
        grossProfitPaise,
        grossMarginPct:
          netSalesPaise > 0 ? round2((grossProfitPaise / netSalesPaise) * 100) : 0,
        operatingExpensesPaise,
        expenseVoucherCount: expenses.length,
        netProfitPaise,
        netMarginPct:
          netSalesPaise > 0 ? round2((netProfitPaise / netSalesPaise) * 100) : 0,
        expenseByCategory: expenseBreakdown.map((eb) => ({
          category: eb.category,
          label: eb.label,
          amountPaise: eb.amountPaise,
          voucherCount: eb.voucherCount,
          sharePct: eb.sharePct,
        })),
        accountingReconciliation: {
          fabricPurchasesSubtotalPaise: fabricPurchases.reduce(
            (s, p) => s + (p.subtotalTaxablePaise ?? 0),
            0
          ),
          fabricPurchasesTotalPaise: fabricPurchases.reduce(
            (s, p) => s + (p.grandTotalPaise ?? 0),
            0
          ),
          fabricPurchasesCount: fabricPurchases.length,
          productionCostCapitalizedPaise: productionReceipts.reduce(
            (s, r) => s + (r.totalBatchCostPaise ?? 0),
            0
          ),
          productionPiecesAccepted: productionReceipts.reduce(
            (s, r) => s + (r.totalAcceptedPieces ?? 0),
            0
          ),
          productionReceiptsCount: productionReceipts.length,
          supplierPaymentsOutflowPaise: supplierPayments.reduce(
            (s, p) => s + (p.amountPaise ?? 0),
            0
          ),
          supplierPaymentsCount: supplierPayments.length,
          customerCollectionsInflowPaise: customerReceipts.reduce(
            (s, r) => s + (r.amountPaise ?? 0),
            0
          ),
          customerReceiptsCount: customerReceipts.length,
        },
      }
    : null;

  // Build breakdown tables
  const salesTrends: SalesTrendRowDTO[] = Array.from(trendMap.values())
    .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey))
    .map((b) => {
      const bucketNetSales =
        b.grossSalesExclGstPaise - b.discountsExclGstPaise - b.returnsExclGstPaise;
      const bucketNetCogs = Math.max(0, b.cogsSoldPaise - b.returnedCogsPaise);
      const bucketGp = bucketNetSales - bucketNetCogs;
      return {
        bucketKey: b.bucketKey,
        label: b.label,
        invoiceCount: b.invoiceCount,
        returnCount: b.returnCount,
        piecesSold: b.piecesSold,
        piecesReturned: b.piecesReturned,
        netPieces: b.piecesSold - b.piecesReturned,
        grossSalesExclGstPaise: b.grossSalesExclGstPaise,
        discountsExclGstPaise: b.discountsExclGstPaise,
        returnsExclGstPaise: b.returnsExclGstPaise,
        netSalesPaise: bucketNetSales,
        netGstPaise: b.netGstPaise,
        ...(profitAccess
          ? {
              netCogsPaise: bucketNetCogs,
              grossProfitPaise: bucketGp,
              grossMarginPct:
                bucketNetSales > 0
                  ? round2((bucketGp / bucketNetSales) * 100)
                  : 0,
            }
          : {}),
      };
    });

  const productSales: ProductSalesRowDTO[] = Array.from(productMap.values())
    .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
    .map((p) => {
      const gp = p.netSalesPaise - p.netCogsPaise;
      return {
        productStyleId: p.productStyleId,
        styleCode: p.styleCode,
        productName: p.productName,
        piecesSold: p.piecesSold,
        piecesReturned: p.piecesReturned,
        netPieces: p.piecesSold - p.piecesReturned,
        netSalesPaise: p.netSalesPaise,
        sharePct:
          netSalesPaise > 0 ? round2((p.netSalesPaise / netSalesPaise) * 100) : 0,
        ...(profitAccess
          ? {
              netCogsPaise: p.netCogsPaise,
              grossProfitPaise: gp,
              grossMarginPct:
                p.netSalesPaise > 0 ? round2((gp / p.netSalesPaise) * 100) : 0,
            }
          : {}),
      };
    });

  const sizeSales: SizeSalesRowDTO[] = Array.from(sizeMap.values())
    .sort((a, b) => compareShirtSizes(a.size, b.size, settings.defaultSizes))
    .map((sz) => {
      const netPcs = sz.piecesSold - sz.piecesReturned;
      return {
        size: sz.size,
        piecesSold: sz.piecesSold,
        piecesReturned: sz.piecesReturned,
        netPieces: netPcs,
        netSalesPaise: sz.netSalesPaise,
        sharePct:
          netSalesPaise > 0
            ? round2((sz.netSalesPaise / netSalesPaise) * 100)
            : 0,
        avgRatePerPiecePaise: netPcs > 0 ? Math.round(sz.netSalesPaise / netPcs) : 0,
      };
    });

  const colorSales: ColorSalesRowDTO[] = Array.from(colorMap.values())
    .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
    .map((c) => ({
      color: c.color,
      piecesSold: c.piecesSold,
      piecesReturned: c.piecesReturned,
      netPieces: c.piecesSold - c.piecesReturned,
      netSalesPaise: c.netSalesPaise,
      sharePct:
        netSalesPaise > 0 ? round2((c.netSalesPaise / netSalesPaise) * 100) : 0,
      ...(profitAccess
        ? {
            netCogsPaise: c.netCogsPaise,
            grossProfitPaise: c.netSalesPaise - c.netCogsPaise,
          }
        : {}),
    }));

  const customerSales: CustomerSalesRowDTO[] = Array.from(
    customerSalesMap.values()
  )
    .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
    .map((c) => ({
      customerId: c.customerId,
      shopName: c.shopName,
      village: c.village,
      city: c.city,
      invoiceCount: c.invoiceCount,
      piecesSold: c.piecesSold,
      netPieces: c.piecesSold - c.piecesReturned,
      netSalesPaise: c.netSalesPaise,
      grossBilledInclGstPaise: c.grossBilledInclGstPaise,
      currentOutstandingPaise: c.currentOutstandingPaise,
    }));

  // Inventory Valuation
  let totalSellablePieces = 0;
  let totalDefectivePieces = 0;
  let finishedWholesaleValuePaise = 0;
  let finishedSellableCostValuePaise = 0;
  let finishedDefectiveCostValuePaise = 0;

  const finishedVariants: InventoryValuationRowDTO[] = variants.map((v) => {
    const sMeta = styleMap.get(v.productStyleId.toString());
    const sellQty = v.currentStock ?? 0;
    const defQty = v.defectiveStock ?? 0;
    const costRate = v.costPricePaise ?? 0;
    const wsRate = v.wholesaleRatePaise ?? 0;
    const sellCostVal = sellQty * costRate;
    const defCostVal = defQty * costRate;
    const wsVal = sellQty * wsRate;

    totalSellablePieces += sellQty;
    totalDefectivePieces += defQty;
    finishedWholesaleValuePaise += wsVal;
    finishedSellableCostValuePaise += sellCostVal;
    finishedDefectiveCostValuePaise += defCostVal;

    return {
      productStyleId: v.productStyleId.toString(),
      styleCode: sMeta?.styleCode ?? "-",
      productName: sMeta?.productName ?? "Shirt Style",
      color: v.color,
      size: v.size,
      sku: v.sku,
      sellableStock: sellQty,
      defectiveStock: defQty,
      wholesaleRatePaise: wsRate,
      wholesaleValuePaise: wsVal,
      ...(costAccess
        ? {
            costPricePaise: costRate,
            sellableCostValuePaise: sellCostVal,
            defectiveCostValuePaise: defCostVal,
          }
        : {}),
    };
  });

  let rawMaterialCostValuePaise = 0;
  const rawMaterialRows: RawMaterialValuationRowDTO[] = hasPermission(
    role,
    "rawMaterials:view"
  )
    ? rawMaterials.map((rm) => {
        const val = Math.round((rm.currentStock ?? 0) * (rm.avgCostPerUnitPaise ?? 0));
        rawMaterialCostValuePaise += val;
        return {
          rawMaterialId: rm._id.toString(),
          code: rm.code,
          name: rm.name,
          materialType: rm.materialType,
          color: rm.color || "",
          unit: rm.unit,
          currentStock: rm.currentStock,
          reorderLevel: rm.reorderLevel,
          ...(costAccess
            ? {
                avgCostPerUnitPaise: rm.avgCostPerUnitPaise,
                stockValuePaise: val,
              }
            : {}),
        };
      })
    : [];

  // Production Cost Report
  const prodAccessible = costAccess || profitAccess;
  let prodAccepted = 0;
  let prodRejected = 0;
  let prodFabric = 0;
  let prodStitch = 0;
  let prodOverheads = 0;
  let prodTotalCost = 0;

  const productionRows: ProductionCostRowDTO[] = prodAccessible
    ? productionReceipts.map((r) => {
        const sMeta = styleMap.get(r.productStyleId.toString());
        const overheads =
          (r.packagingCostPaise ?? 0) +
          (r.transportCostPaise ?? 0) +
          (r.otherFinishingCostPaise ?? 0);
        prodAccepted += r.totalAcceptedPieces ?? 0;
        prodRejected += r.totalRejectedPieces ?? 0;
        prodFabric += r.fabricConsumedCostPaise ?? 0;
        prodStitch += r.stitchingChargePaise ?? 0;
        prodOverheads += overheads;
        prodTotalCost += r.totalBatchCostPaise ?? 0;

        return {
          receiptId: r._id.toString(),
          receiptNumber: r.receiptNumber,
          receiptDate: r.receiptDate.toISOString(),
          challanNumber: r.challanNumber,
          jobWorkerName: r.jobWorkerName,
          styleCode: sMeta?.styleCode ?? "-",
          productName: sMeta?.productName ?? "Garment Batch",
          acceptedPieces: r.totalAcceptedPieces,
          rejectedPieces: r.totalRejectedPieces ?? 0,
          fabricConsumedCostPaise: r.fabricConsumedCostPaise ?? 0,
          accessoriesCostPaise: r.accessoriesCostPaise ?? 0,
          stitchingChargePaise: r.stitchingChargePaise ?? 0,
          overheadsCostPaise: overheads,
          totalBatchCostPaise: r.totalBatchCostPaise ?? 0,
          costPerShirtPaise: r.allocatedCostPerGoodShirtPaise ?? 0,
        };
      })
    : [];

  // Supplier Payables
  const supplierRows: SupplierPayableRowDTO[] = suppliersAccess
    ? suppliers.map((s) => ({
        supplierId: s._id.toString(),
        name: s.name,
        partyType: s.partyType,
        city: s.city || "",
        phone: s.phone || "",
        openingBalancePaise: s.openingBalancePaise ?? 0,
        totalBilledPaise: s.totalBilledPaise ?? 0,
        totalPaidPaise: s.totalPaidPaise ?? 0,
        outstandingPayablePaise: s.outstandingPayablePaise ?? 0,
      }))
    : [];

  // Customer Receivables & Aging
  const nowMs = Date.now();
  const agingByCustomer = new Map<
    string,
    {
      overdue: number;
      b0_15: number;
      b16_30: number;
      b31_60: number;
      b60Plus: number;
    }
  >();

  for (const inv of unpaidInvoices) {
    const cid = inv.customerId.toString();
    let agg = agingByCustomer.get(cid);
    if (!agg) {
      agg = { overdue: 0, b0_15: 0, b16_30: 0, b31_60: 0, b60Plus: 0 };
      agingByCustomer.set(cid, agg);
    }
    const due = inv.balanceDuePaise ?? 0;
    const baseTime = (inv.dueDate ?? inv.invoiceDate).getTime();
    if (inv.dueDate && inv.dueDate.getTime() < nowMs) {
      agg.overdue += due;
    }
    const ageDays = Math.max(0, Math.floor((nowMs - baseTime) / 86400000));
    if (ageDays <= 15) agg.b0_15 += due;
    else if (ageDays <= 30) agg.b16_30 += due;
    else if (ageDays <= 60) agg.b31_60 += due;
    else agg.b60Plus += due;
  }

  const receivableRows: CustomerReceivableRowDTO[] = outstandingAccess
    ? customers
        .filter((c) => c.outstandingBalancePaise !== 0 || c.totalInvoicedPaise > 0)
        .map((c) => {
          const ag = agingByCustomer.get(c._id.toString());
          return {
            customerId: c._id.toString(),
            customerCode: c.customerCode,
            shopName: c.shopName,
            ownerName: c.ownerName || "",
            village: c.village || c.city || "",
            phone: c.phone,
            totalInvoicedPaise: c.totalInvoicedPaise ?? 0,
            totalPaidPaise: c.totalPaidPaise ?? 0,
            totalReturnedPaise: c.totalReturnedPaise ?? 0,
            outstandingBalancePaise: c.outstandingBalancePaise ?? 0,
            overdueAmountPaise: ag?.overdue ?? 0,
            bucket0To15Paise: ag?.b0_15 ?? 0,
            bucket16To30Paise: ag?.b16_30 ?? 0,
            bucket31To60Paise: ag?.b31_60 ?? 0,
            bucketOver60Paise: ag?.b60Plus ?? 0,
          };
        })
    : [];

  return {
    dateRange: {
      preset: resolvedRange.preset,
      fromDateStr: resolvedRange.fromDateStr,
      toDateStr: resolvedRange.toDateStr,
      label: resolvedRange.label,
    },
    granularity,
    permissions: {
      profitAccess,
      costAccess,
      suppliersAccess,
      outstandingAccess,
      expensesAccess,
    },
    pnl,
    salesSummary: {
      invoiceCount: invoices.length,
      returnCount: returns.length,
      totalPiecesSold,
      totalPiecesReturned,
      netPiecesSold: totalPiecesSold - totalPiecesReturned,
      grossSalesExclGstPaise,
      salesDiscountsExclGstPaise,
      salesReturnsExclGstPaise,
      netSalesPaise,
      netGstLiabilityPaise,
      operatingExpensesPaise: expensesAccess ? operatingExpensesPaise : null,
    },
    salesTrends,
    productSales,
    sizeSales,
    colorSales,
    customerSales,
    expenseBreakdown: expensesAccess ? expenseBreakdown : [],
    inventoryValuation: {
      summary: {
        totalSellablePieces,
        totalDefectivePieces,
        finishedWholesaleValuePaise,
        ...(costAccess
          ? {
              finishedSellableCostValuePaise,
              finishedDefectiveCostValuePaise,
              rawMaterialCostValuePaise,
              totalInventoryCostValuePaise:
                finishedSellableCostValuePaise +
                finishedDefectiveCostValuePaise +
                rawMaterialCostValuePaise,
            }
          : {}),
      },
      finishedVariants,
      rawMaterials: rawMaterialRows,
    },
    productionCost: {
      accessible: prodAccessible,
      summary: prodAccessible
        ? {
            batchCount: productionReceipts.length,
            totalAcceptedPieces: prodAccepted,
            totalRejectedPieces: prodRejected,
            totalFabricCostPaise: prodFabric,
            totalStitchingCostPaise: prodStitch,
            totalOverheadsCostPaise: prodOverheads,
            totalBatchCostPaise: prodTotalCost,
            weightedAvgCostPerShirtPaise:
              prodAccepted > 0 ? Math.round(prodTotalCost / prodAccepted) : 0,
          }
        : null,
      rows: productionRows,
    },
    supplierPayables: {
      accessible: suppliersAccess,
      totalPayablePaise: supplierRows.reduce(
        (s, r) => s + Math.max(0, r.outstandingPayablePaise),
        0
      ),
      totalBilledPaise: supplierRows.reduce((s, r) => s + r.totalBilledPaise, 0),
      totalPaidPaise: supplierRows.reduce((s, r) => s + r.totalPaidPaise, 0),
      rows: supplierRows,
    },
    customerReceivables: {
      accessible: outstandingAccess,
      totalReceivablePaise: receivableRows.reduce(
        (s, r) => s + Math.max(0, r.outstandingBalancePaise),
        0
      ),
      totalOverduePaise: receivableRows.reduce(
        (s, r) => s + r.overdueAmountPaise,
        0
      ),
      rows: receivableRows,
    },
  };
}

export async function exportAccountingReportCsv(params: {
  role: UserRole;
  type: ReportExportType;
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  granularity?: string | null;
}): Promise<{ filename: string; csv: string }> {
  const report = await generateBusinessReports({
    role: params.role,
    preset: params.preset,
    from: params.from,
    to: params.to,
    granularity: params.granularity,
  });

  const periodTag = (report.dateRange.fromDateStr || report.dateRange.preset)
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/g, "-");

  switch (params.type) {
    case "pnl": {
      if (!report.pnl) {
        throw new ApiError(403, "Profit & Loss export requires reports:profit permission");
      }
      const p = report.pnl;
      const headers = ["Line Item", "Formula / Accounting Note", "Amount (INR)"];
      const rows: Array<Array<string | number>> = [
        ["Period", report.dateRange.label, `${p.invoiceCount} invoices / ${p.netPiecesSold} net pcs`],
        ["Gross Sales Revenue (Excl. GST)", "Invoiced sales before discounts & tax", paiseToDecimalString(p.grossSalesExclGstPaise)],
        ["Less: Sales Discounts (Excl. GST)", "Line & bill discounts granted", paiseToDecimalString(-p.salesDiscountsExclGstPaise)],
        ["Less: Sales Returns (Excl. GST)", "Posted credit notes & returns", paiseToDecimalString(-p.salesReturnsExclGstPaise)],
        ["Net Sales", "Sales Revenue - Discounts - Returns", paiseToDecimalString(p.netSalesPaise)],
        ["Less: COGS Sold", "Actual recorded cost of shirts invoiced", paiseToDecimalString(p.cogsSoldPaise)],
        ["Add Back: Restocked Return COGS", "Good pieces returned to sellable stock", paiseToDecimalString(-p.restockedReturnedCogsPaise)],
        ["Net Cost of Goods Sold (COGS)", "Recorded cost of net shirts sold", paiseToDecimalString(p.netCogsPaise)],
        ["Gross Profit", `Net Sales - COGS (${p.grossMarginPct}%)`, paiseToDecimalString(p.grossProfitPaise)],
        ["Less: Operating Expenses", `${p.expenseVoucherCount} posted expense vouchers`, paiseToDecimalString(p.operatingExpensesPaise)],
        ...p.expenseByCategory.map((eb) => [
          `  - ${eb.label}`,
          `${eb.voucherCount} vouchers`,
          paiseToDecimalString(eb.amountPaise),
        ]),
        ["Net Profit", `Gross Profit - Operating Expenses (${p.netMarginPct}%)`, paiseToDecimalString(p.netProfitPaise)],
        ["Net GST Collected (Tax Liability)", "Excluded from Revenue & Profit", paiseToDecimalString(p.netGstLiabilityPaise)],
        ["Fabric Purchases (Asset, NOT OPEX)", `${p.accountingReconciliation.fabricPurchasesCount} bills capitalized to Raw Material`, paiseToDecimalString(p.accountingReconciliation.fabricPurchasesTotalPaise)],
        ["Production Cost Capitalized (Asset)", `${p.accountingReconciliation.productionReceiptsCount} batches capitalized to Finished Goods`, paiseToDecimalString(p.accountingReconciliation.productionCostCapitalizedPaise)],
        ["Supplier Payments (Liability Settlement, NOT OPEX)", `${p.accountingReconciliation.supplierPaymentsCount} payments`, paiseToDecimalString(p.accountingReconciliation.supplierPaymentsOutflowPaise)],
        ["Customer Receipts (Receivable Settlement, NOT Revenue)", `${p.accountingReconciliation.customerReceiptsCount} receipts`, paiseToDecimalString(p.accountingReconciliation.customerCollectionsInflowPaise)],
      ];
      return {
        filename: `vastraflow-pnl-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "sales_trend": {
      const hasProfit = Boolean(report.permissions.profitAccess);
      const headers = [
        "Period",
        "Invoices",
        "Returns",
        "Pieces Sold",
        "Returned Pieces",
        "Net Pieces",
        "Gross Sales Excl GST (INR)",
        "Discounts (INR)",
        "Returns Excl GST (INR)",
        "Net Sales (INR)",
        "Net GST (INR)",
        ...(hasProfit ? ["COGS (INR)", "Gross Profit (INR)", "Margin %"] : []),
      ];
      const rows = report.salesTrends.map((r) => [
        r.label,
        r.invoiceCount,
        r.returnCount,
        r.piecesSold,
        r.piecesReturned,
        r.netPieces,
        paiseToDecimalString(r.grossSalesExclGstPaise),
        paiseToDecimalString(r.discountsExclGstPaise),
        paiseToDecimalString(r.returnsExclGstPaise),
        paiseToDecimalString(r.netSalesPaise),
        paiseToDecimalString(r.netGstPaise),
        ...(hasProfit
          ? [
              paiseToDecimalString(r.netCogsPaise ?? 0),
              paiseToDecimalString(r.grossProfitPaise ?? 0),
              `${r.grossMarginPct ?? 0}%`,
            ]
          : []),
      ]);
      return {
        filename: `vastraflow-sales-${report.granularity.toLowerCase()}-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "product_sales": {
      const hasProfit = Boolean(report.permissions.profitAccess);
      const headers = [
        "Style Code",
        "Product Name",
        "Pieces Sold",
        "Returned Pieces",
        "Net Pieces",
        "Net Sales (INR)",
        "Sales Share %",
        ...(hasProfit ? ["COGS (INR)", "Gross Profit (INR)", "Margin %"] : []),
      ];
      const rows = report.productSales.map((r) => [
        r.styleCode,
        r.productName,
        r.piecesSold,
        r.piecesReturned,
        r.netPieces,
        paiseToDecimalString(r.netSalesPaise),
        `${r.sharePct}%`,
        ...(hasProfit
          ? [
              paiseToDecimalString(r.netCogsPaise ?? 0),
              paiseToDecimalString(r.grossProfitPaise ?? 0),
              `${r.grossMarginPct ?? 0}%`,
            ]
          : []),
      ]);
      return {
        filename: `vastraflow-product-sales-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "size_sales": {
      const headers = [
        "Size",
        "Pieces Sold",
        "Returned Pieces",
        "Net Pieces",
        "Net Sales (INR)",
        "Avg Rate / Piece (INR)",
        "Share %",
      ];
      const rows = report.sizeSales.map((r) => [
        r.size,
        r.piecesSold,
        r.piecesReturned,
        r.netPieces,
        paiseToDecimalString(r.netSalesPaise),
        paiseToDecimalString(r.avgRatePerPiecePaise),
        `${r.sharePct}%`,
      ]);
      return {
        filename: `vastraflow-size-sales-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "color_sales": {
      const hasProfit = Boolean(report.permissions.profitAccess);
      const headers = [
        "Colour",
        "Pieces Sold",
        "Returned Pieces",
        "Net Pieces",
        "Net Sales (INR)",
        "Share %",
        ...(hasProfit ? ["COGS (INR)", "Gross Profit (INR)"] : []),
      ];
      const rows = report.colorSales.map((r) => [
        r.color,
        r.piecesSold,
        r.piecesReturned,
        r.netPieces,
        paiseToDecimalString(r.netSalesPaise),
        `${r.sharePct}%`,
        ...(hasProfit
          ? [
              paiseToDecimalString(r.netCogsPaise ?? 0),
              paiseToDecimalString(r.grossProfitPaise ?? 0),
            ]
          : []),
      ]);
      return {
        filename: `vastraflow-color-sales-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "customer_sales": {
      const headers = [
        "Retail Shop Name",
        "Village / Town",
        "City",
        "Invoices",
        "Pieces Sold",
        "Net Pieces",
        "Net Sales Excl GST (INR)",
        "Gross Billed Incl GST (INR)",
        "Current Outstanding (INR)",
      ];
      const rows = report.customerSales.map((r) => [
        r.shopName,
        r.village || "-",
        r.city || "-",
        r.invoiceCount,
        r.piecesSold,
        r.netPieces,
        paiseToDecimalString(r.netSalesPaise),
        paiseToDecimalString(r.grossBilledInclGstPaise),
        paiseToDecimalString(r.currentOutstandingPaise),
      ]);
      return {
        filename: `vastraflow-customer-sales-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "expenses": {
      if (!report.permissions.expensesAccess) {
        throw new ApiError(403, "Expense report requires expenses:view permission");
      }
      const headers = [
        "Expense Category",
        "Vouchers",
        "Base Expense (INR)",
        "Input GST (INR)",
        "Total Paid (INR)",
        "Share %",
      ];
      const rows = report.expenseBreakdown.map((r) => [
        r.label,
        r.voucherCount,
        paiseToDecimalString(r.amountPaise),
        paiseToDecimalString(r.gstAmountPaise),
        paiseToDecimalString(r.totalAmountPaise),
        `${r.sharePct}%`,
      ]);
      return {
        filename: `vastraflow-expense-summary-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "inventory_valuation": {
      const hasCost = report.permissions.costAccess;
      const headers = [
        "Type",
        "Code / SKU",
        "Name / Style",
        "Colour",
        "Size / Unit",
        "Sellable Stock",
        "Defective Stock",
        ...(hasCost ? ["Unit Cost (INR)", "Sellable Cost Value (INR)", "Defective Cost Value (INR)"] : []),
        "Wholesale Rate (INR)",
        "Wholesale Value (INR)",
      ];
      const rows: Array<Array<string | number>> = [
        ...report.inventoryValuation.finishedVariants.map((v) => [
          "Finished Good",
          v.sku,
          `${v.styleCode} - ${v.productName}`,
          v.color,
          v.size,
          v.sellableStock,
          v.defectiveStock,
          ...(hasCost
            ? [
                paiseToDecimalString(v.costPricePaise ?? 0),
                paiseToDecimalString(v.sellableCostValuePaise ?? 0),
                paiseToDecimalString(v.defectiveCostValuePaise ?? 0),
              ]
            : []),
          paiseToDecimalString(v.wholesaleRatePaise),
          paiseToDecimalString(v.wholesaleValuePaise),
        ]),
        ...report.inventoryValuation.rawMaterials.map((rm) => [
          `Raw ${rm.materialType}`,
          rm.code,
          rm.name,
          rm.color || "-",
          rm.unit,
          rm.currentStock,
          0,
          ...(hasCost
            ? [
                paiseToDecimalString(rm.avgCostPerUnitPaise ?? 0),
                paiseToDecimalString(rm.stockValuePaise ?? 0),
                "0.00",
              ]
            : []),
          "0.00",
          "0.00",
        ]),
      ];
      return {
        filename: `vastraflow-inventory-valuation.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "production_cost": {
      if (!report.productionCost.accessible) {
        throw new ApiError(403, "Production cost export requires products:cost or reports:profit permission");
      }
      const headers = [
        "Receipt No",
        "Receipt Date",
        "Challan No",
        "Job Worker",
        "Style Code",
        "Product Name",
        "Accepted Pieces",
        "Rejected Pieces",
        "Fabric Cost (INR)",
        "Accessories Cost (INR)",
        "Stitching Charge (INR)",
        "Overheads (INR)",
        "Total Batch Cost (INR)",
        "Cost Per Shirt (INR)",
      ];
      const rows = report.productionCost.rows.map((r) => [
        r.receiptNumber,
        formatDate(r.receiptDate),
        r.challanNumber,
        r.jobWorkerName,
        r.styleCode,
        r.productName,
        r.acceptedPieces,
        r.rejectedPieces,
        paiseToDecimalString(r.fabricConsumedCostPaise),
        paiseToDecimalString(r.accessoriesCostPaise),
        paiseToDecimalString(r.stitchingChargePaise),
        paiseToDecimalString(r.overheadsCostPaise),
        paiseToDecimalString(r.totalBatchCostPaise),
        paiseToDecimalString(r.costPerShirtPaise),
      ]);
      return {
        filename: `vastraflow-production-cost-${periodTag}.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "supplier_payables": {
      if (!report.supplierPayables.accessible) {
        throw new ApiError(403, "Supplier payable export requires suppliers:view permission");
      }
      const headers = [
        "Supplier / Job Worker",
        "Party Type",
        "City",
        "Phone",
        "Opening Balance (INR)",
        "Total Billed (INR)",
        "Total Paid (INR)",
        "Outstanding Payable (INR)",
      ];
      const rows = report.supplierPayables.rows.map((r) => [
        r.name,
        r.partyType,
        r.city || "-",
        r.phone || "-",
        paiseToDecimalString(r.openingBalancePaise),
        paiseToDecimalString(r.totalBilledPaise),
        paiseToDecimalString(r.totalPaidPaise),
        paiseToDecimalString(r.outstandingPayablePaise),
      ]);
      return {
        filename: `vastraflow-supplier-payables.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }

    case "customer_receivables": {
      if (!report.customerReceivables.accessible) {
        throw new ApiError(403, "Customer receivable export requires outstanding:view permission");
      }
      const headers = [
        "Customer Code",
        "Retail Shop Name",
        "Owner",
        "Village / Town",
        "Phone",
        "Total Invoiced (INR)",
        "Total Paid (INR)",
        "Total Returned (INR)",
        "Outstanding Balance (INR)",
        "Overdue (INR)",
        "0-15 Days (INR)",
        "16-30 Days (INR)",
        "31-60 Days (INR)",
        "60+ Days (INR)",
      ];
      const rows = report.customerReceivables.rows.map((r) => [
        r.customerCode,
        r.shopName,
        r.ownerName || "-",
        r.village || "-",
        r.phone,
        paiseToDecimalString(r.totalInvoicedPaise),
        paiseToDecimalString(r.totalPaidPaise),
        paiseToDecimalString(r.totalReturnedPaise),
        paiseToDecimalString(r.outstandingBalancePaise),
        paiseToDecimalString(r.overdueAmountPaise),
        paiseToDecimalString(r.bucket0To15Paise),
        paiseToDecimalString(r.bucket16To30Paise),
        paiseToDecimalString(r.bucket31To60Paise),
        paiseToDecimalString(r.bucketOver60Paise),
      ]);
      return {
        filename: `vastraflow-customer-receivables.csv`,
        csv: buildCsvDocument(headers, rows),
      };
    }
  }
}

export { getExpenseCategoryLabel };
