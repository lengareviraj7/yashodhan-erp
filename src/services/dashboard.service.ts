import { hasPermission } from "@/lib/auth/permissions";
import {
  calculateColourSetInventoryBreakdown,
  compareShirtSizes,
} from "@/lib/domain/product-pricing";
import { getExpenseCategoryLabel, normalizeExpenseCategory } from "@/lib/accounting/constants";
import {
  buildDateMatch,
  resolveAccountingDateRange,
} from "@/lib/accounting/date-ranges";
import { round2 } from "@/lib/format";
import {
  getDashboardFinancialSnapshot,
  type DashboardFinancialCardsDTO,
} from "@/services/accounting.service";
import { Customer } from "@/models/Customer";
import { Expense } from "@/models/Expense";
import { FabricPurchase } from "@/models/FabricPurchase";
import { JobWorkOrder } from "@/models/JobWorkOrder";
import { PaymentReceipt } from "@/models/PaymentReceipt";
import { ProductionReceipt } from "@/models/ProductionReceipt";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SalesInvoice } from "@/models/SalesInvoice";
import { SalesReturn } from "@/models/SalesReturn";
import { getShopSettings } from "@/models/ShopSettings";
import { SizeSet } from "@/models/SizeSet";
import { StockMovement } from "@/models/StockMovement";
import { Supplier } from "@/models/Supplier";
import { SupplierPayment } from "@/models/SupplierPayment";
import type { UserRole } from "@/types/next-auth";

export interface DailySalesPointDTO {
  dateKey: string;
  label: string;
  netSalesPaise: number;
  invoiceCount: number;
  piecesSold: number;
}

export interface MonthlySalesPointDTO {
  monthKey: string;
  label: string;
  netSalesPaise: number;
  grossProfitPaise?: number;
  invoiceCount: number;
  piecesSold: number;
}

export interface DashboardProductSalesItemDTO {
  productStyleId: string;
  styleCode: string;
  productName: string;
  piecesSold: number;
  netPieces: number;
  netSalesPaise: number;
  sharePct: number;
  setPieces: number;
  loosePieces: number;
}

export interface DashboardSizeSalesItemDTO {
  size: string;
  netPieces: number;
  netSalesPaise: number;
  sharePct: number;
}

export interface DashboardExpenseSliceDTO {
  category: string;
  label: string;
  amountPaise: number;
  voucherCount: number;
  sharePct: number;
}

export interface DashboardRecentInvoiceDTO {
  _id: string;
  invoiceNumber: string;
  customerName: string;
  totalPieces: number;
  grandTotalPaise: number;
  balanceDuePaise: number;
  paymentStatus: string;
  invoiceDate: string;
}

export interface DashboardRecentPaymentDTO {
  _id: string;
  number: string;
  partyName: string;
  direction: "IN" | "OUT";
  paymentMode: string;
  amountPaise: number;
  date: string;
  href: string;
}

export interface DashboardRecentProductionReceiptDTO {
  _id: string;
  receiptNumber: string;
  jobWorkOrderId: string;
  challanNumber: string;
  jobWorkerName: string;
  acceptedPieces: number;
  rejectedPieces: number;
  receiptDate: string;
}

export interface DashboardRecentPurchaseDTO {
  _id: string;
  purchaseNumber: string;
  supplierName: string;
  grandTotalPaise: number;
  balancePayablePaise: number;
  purchaseDate: string;
}

export interface DashboardStockMovementDTO {
  _id: string;
  itemType: "RAW_MATERIAL" | "FINISHED_GOOD";
  skuLabel: string;
  color: string;
  size: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  unit: string;
  referenceNumber: string;
  referenceHref?: string;
  createdAt: string;
}

export interface DashboardLowStockAlertDTO {
  _id: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  sku: string;
  color: string;
  size: string;
  currentStock: number;
  minStockLevel: number;
}

export interface DashboardPendingProductionAlertDTO {
  _id: string;
  challanNumber: string;
  jobWorkerName: string;
  productName: string;
  primaryColor: string;
  status: string;
  totalPlannedPieces: number;
  totalReceivedPieces: number;
  pendingPieces: number;
  expectedReturnDate: string | null;
  isOverdue: boolean;
}

export interface DashboardCustomerBalanceAlertDTO {
  _id: string;
  shopName: string;
  village: string;
  phone: string;
  outstandingBalancePaise: number;
  overdueAmountPaise: number;
}

export interface DashboardSupplierPayableAlertDTO {
  _id: string;
  name: string;
  partyType: string;
  city: string;
  outstandingPayablePaise: number;
}

export interface DashboardUnprocessedReceiptAlertDTO {
  id: string;
  kind: "AWAITING_RECEIPT" | "UNSETTLED_RECEIPT" | "QC_REJECTED";
  title: string;
  subtitle: string;
  badgeText: string;
  severity: "warning" | "danger";
  href: string;
  date: string;
}

export interface OperationalDashboardSnapshotDTO {
  financial: DashboardFinancialCardsDTO;
  summary: {
    todaysSalesPaise: number | null;
    todaysInvoicesCount: number | null;
    todaysPiecesSold: number | null;
    totalOutstandingPaise: number | null;
    pendingCustomersCount: number | null;
    availableShirtsCount: number;
    defectiveShirtsCount: number;
    completeSetsAvailable: number;
    monthlyGrossProfitPaise: number | null;
    monthlyGrossMarginPct: number | null;
    monthlyNetSalesPaise: number | null;
    lowStockProductsCount: number;
    outOfStockProductsCount: number;
    activeProductsCount: number;
    activeSkusCount: number;
    activeSizeSetsCount: number;
  };
  permissions: {
    canViewSales: boolean;
    canViewProfit: boolean;
    canViewExpenses: boolean;
    canViewCustomerOutstanding: boolean;
    canViewSupplierOutstanding: boolean;
    canViewRawMaterials: boolean;
    canViewPurchases: boolean;
    canViewJobWork: boolean;
    canViewBilling: boolean;
    canViewInventory: boolean;
    canViewReports: boolean;
    canViewAudit: boolean;
    canManageUsers: boolean;
    canViewSettings: boolean;
  };
  charts: {
    dailySalesLast7Days: DailySalesPointDTO[];
    monthlySalesLast6Months: MonthlySalesPointDTO[];
    productWiseSales: DashboardProductSalesItemDTO[];
    topSellingDesigns: DashboardProductSalesItemDTO[];
    sizeWiseSales: DashboardSizeSalesItemDTO[];
    expenseDistribution: DashboardExpenseSliceDTO[];
  };
  recentActivity: {
    recentInvoices: DashboardRecentInvoiceDTO[];
    recentPayments: DashboardRecentPaymentDTO[];
    recentProductionReceipts: DashboardRecentProductionReceiptDTO[];
    recentPurchases: DashboardRecentPurchaseDTO[];
    importantStockMovements: DashboardStockMovementDTO[];
  };
  alerts: {
    lowStockSizes: DashboardLowStockAlertDTO[];
    pendingProductionOrders: DashboardPendingProductionAlertDTO[];
    unpaidCustomerBalances: DashboardCustomerBalanceAlertDTO[];
    outstandingSupplierPayments: DashboardSupplierPayableAlertDTO[];
    unprocessedProductionReceipts: DashboardUnprocessedReceiptAlertDTO[];
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDayShortLabel(ymd: string): string {
  const dt = new Date(`${ymd}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

function formatMonthShortLabel(ym: string): string {
  const dt = new Date(`${ym}-01T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(dt);
}

function resolveMovementReferenceHref(
  referenceType: string,
  referenceId?: string
): string | undefined {
  if (!referenceId) return undefined;
  switch (referenceType) {
    case "SALES_INVOICE":
      return `/print/invoices/${referenceId}`;
    case "JOB_WORK_ORDER":
      return `/job-work/${referenceId}`;
    case "PRODUCTION_RECEIPT":
      return "/job-work?tab=orders";
    case "FABRIC_PURCHASE":
      return "/purchases";
    default:
      return undefined;
  }
}

export async function getOperationalDashboardSnapshot(params: {
  role: UserRole;
  preset?: string | null;
  now?: Date;
}): Promise<OperationalDashboardSnapshotDTO> {
  const now = params.now ?? new Date();
  const { role } = params;

  const canViewSales =
    hasPermission(role, "reports:view") || hasPermission(role, "billing:create") || hasPermission(role, "billing:view");
  const canViewProfit = hasPermission(role, "reports:profit");
  const canViewExpenses = hasPermission(role, "expenses:view");
  const canViewCustomerOutstanding = hasPermission(role, "outstanding:view");
  const canViewSupplierOutstanding = hasPermission(role, "suppliers:view");
  const canViewRawMaterials = hasPermission(role, "rawMaterials:view");
  const canViewPurchases = hasPermission(role, "purchases:view");
  const canViewJobWork = hasPermission(role, "jobWork:view");
  const canViewBilling = hasPermission(role, "billing:view");
  const canViewInventory = hasPermission(role, "inventory:view");
  const canViewReports = hasPermission(role, "reports:view");
  const canViewAudit = hasPermission(role, "audit:view");
  const canManageUsers = hasPermission(role, "users:manage");
  const canViewSettings = hasPermission(role, "settings:view");

  // Resolve standard ranges
  const todayRange = resolveAccountingDateRange({ preset: "TODAY", now });
  const thisMonthRange = resolveAccountingDateRange({
    preset: "THIS_MONTH",
    now,
  });
  const selectedRange = resolveAccountingDateRange({
    preset: params.preset,
    defaultPreset: "THIS_MONTH",
    now,
  });

  // 7-day rolling window (today - 6 days .. today)
  const utcToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const sevenDaysAgo = new Date(utcToday.getTime());
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
  const endOfToday = new Date(
    Date.UTC(
      utcToday.getUTCFullYear(),
      utcToday.getUTCMonth(),
      utcToday.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );

  // 6-month rolling window (start of month - 5 months .. end of current month)
  const sixMonthsStart = new Date(
    Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth() - 5, 1, 0, 0, 0, 0)
  );
  const currentMonthEnd = new Date(
    Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth() + 1, 0, 23, 59, 59, 999)
  );

  const selectedDateMatch = buildDateMatch(selectedRange);
  const selectedInvoiceMatch: Record<string, unknown> = { status: "ISSUED" };
  const selectedReturnMatch: Record<string, unknown> = { status: "POSTED" };
  const selectedExpenseMatch: Record<string, unknown> = { status: "POSTED" };
  if (selectedDateMatch) {
    selectedInvoiceMatch.invoiceDate = selectedDateMatch;
    selectedReturnMatch.returnDate = selectedDateMatch;
    selectedExpenseMatch.expenseDate = selectedDateMatch;
  }

  const [
    settings,
    financial,
    activeProducts,
    activeVariants,
    activeSizeSets,
    sixMonthInvoices,
    sixMonthReturns,
    selectedInvoices,
    selectedReturns,
    selectedExpenses,
    recentInvoices,
    recentCustomerReceipts,
    recentSupplierPayments,
    recentProductionReceipts,
    recentPurchases,
    recentMovements,
    openJobOrders,
    unpaidCustomerRows,
    overdueCustomerInvoices,
    outstandingSuppliers,
    openProductionReceipts,
  ] = await Promise.all([
    getShopSettings(),
    getDashboardFinancialSnapshot({
      role,
      preset: selectedRange.preset,
    }),
    ProductStyle.find({ status: "ACTIVE", isDeleted: false })
      .select("_id styleCode name")
      .lean(),
    ProductVariant.find({ isDeleted: false, isActive: true })
      .select(
        "_id productStyleId sku color size currentStock defectiveStock minStockLevel"
      )
      .lean(),
    SizeSet.find({ isDeleted: false, isActive: true })
      .select("_id productStyleId color setName setCode isDefault items")
      .lean(),
    canViewSales
      ? SalesInvoice.find({
          status: "ISSUED",
          invoiceDate: { $gte: sixMonthsStart, $lte: currentMonthEnd },
        })
          .select(
            "invoiceDate subtotalTaxablePaise totalCogsPaise totalPieces"
          )
          .lean()
      : Promise.resolve([]),
    canViewSales
      ? SalesReturn.find({
          status: "POSTED",
          returnDate: { $gte: sixMonthsStart, $lte: currentMonthEnd },
        })
          .select("returnDate subtotalTaxablePaise totalReturnedPieces items")
          .lean()
      : Promise.resolve([]),
    canViewSales
      ? SalesInvoice.find(selectedInvoiceMatch)
          .select("invoiceDate sizeSetLines looseLines totalPieces subtotalTaxablePaise")
          .lean()
      : Promise.resolve([]),
    canViewSales
      ? SalesReturn.find(selectedReturnMatch)
          .select("returnDate subtotalTaxablePaise items")
          .lean()
      : Promise.resolve([]),
    canViewExpenses
      ? Expense.find(selectedExpenseMatch)
          .select("category amountPaise")
          .lean()
      : Promise.resolve([]),
    canViewBilling || canViewSales
      ? SalesInvoice.find({ status: "ISSUED" })
          .select(
            "invoiceNumber customerName totalPieces grandTotalPaise balanceDuePaise paymentStatus invoiceDate"
          )
          .sort({ invoiceDate: -1, createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
    canViewCustomerOutstanding || hasPermission(role, "payments:record")
      ? PaymentReceipt.find({ status: "POSTED" })
          .select(
            "receiptNumber customerId customerName paymentMode amountPaise receiptDate"
          )
          .sort({ receiptDate: -1, createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
    canViewSupplierOutstanding
      ? SupplierPayment.find({ status: "POSTED" })
          .select(
            "paymentNumber supplierId supplierName paymentMode amountPaise paymentDate"
          )
          .sort({ paymentDate: -1, createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
    canViewJobWork
      ? ProductionReceipt.find({ status: "POSTED" })
          .select(
            "receiptNumber jobWorkOrderId challanNumber jobWorkerName totalAcceptedPieces totalRejectedPieces receiptDate"
          )
          .sort({ receiptDate: -1, createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
    canViewPurchases
      ? FabricPurchase.find({ status: "POSTED" })
          .select(
            "purchaseNumber supplierName grandTotalPaise balancePayablePaise purchaseDate"
          )
          .sort({ purchaseDate: -1, createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
    canViewInventory || canViewRawMaterials
      ? StockMovement.find({
          ...(canViewRawMaterials ? {} : { itemType: "FINISHED_GOOD" }),
          movementType: {
            $in: [
              "PURCHASE_IN",
              "JOB_ISSUE",
              "JOB_RECEIVE",
              "JOB_DEFECTIVE",
              "SALE_OUT",
              "SALES_RETURN",
              "ADJUSTMENT_IN",
              "ADJUSTMENT_OUT",
            ],
          },
        })
          .select(
            "itemType skuLabel color size movementType quantityDelta balanceAfter unit referenceType referenceId referenceNumber createdAt"
          )
          .sort({ createdAt: -1 })
          .limit(6)
          .lean()
      : Promise.resolve([]),
    canViewJobWork
      ? JobWorkOrder.find({
          status: { $in: ["DRAFT", "ISSUED", "IN_PROGRESS", "PARTIAL_RECEIVED"] },
        })
          .select(
            "challanNumber jobWorkerName productName primaryColor status totalPlannedPieces totalReceivedPieces expectedReturnDate issueDate createdAt"
          )
          .sort({ expectedReturnDate: 1, issueDate: 1 })
          .limit(12)
          .lean()
      : Promise.resolve([]),
    canViewCustomerOutstanding
      ? Customer.find({ isDeleted: false, outstandingBalancePaise: { $gt: 0 } })
          .select("shopName village phone outstandingBalancePaise")
          .sort({ outstandingBalancePaise: -1 })
          .limit(6)
          .lean()
      : Promise.resolve([]),
    canViewCustomerOutstanding
      ? SalesInvoice.find({
          status: "ISSUED",
          balanceDuePaise: { $gt: 0 },
          dueDate: { $lt: now },
        })
          .select("customerId balanceDuePaise")
          .lean()
      : Promise.resolve([]),
    canViewSupplierOutstanding
      ? Supplier.find({ isDeleted: false, outstandingPayablePaise: { $gt: 0 } })
          .select("name partyType city outstandingPayablePaise")
          .sort({ outstandingPayablePaise: -1 })
          .limit(6)
          .lean()
      : Promise.resolve([]),
    canViewJobWork
      ? ProductionReceipt.find({
          status: "POSTED",
          $or: [
            { balancePayablePaise: { $gt: 0 } },
            { totalRejectedPieces: { $gt: 0 } },
          ],
        })
          .select(
            "receiptNumber jobWorkOrderId challanNumber jobWorkerName balancePayablePaise totalRejectedPieces receiptDate"
          )
          .sort({ receiptDate: -1 })
          .limit(6)
          .lean()
      : Promise.resolve([]),
  ]);

  const activeStyleMap = new Map(
    activeProducts.map((p) => [
      p._id.toString(),
      { styleCode: p.styleCode, productName: p.name },
    ])
  );

  // 1. Inventory totals + exact complete sets availability via FLOOR bottleneck formula
  let availableShirtsCount = 0;
  let defectiveShirtsCount = 0;
  let lowStockProductsCount = 0;
  let outOfStockProductsCount = 0;

  const variantsByStyleColor = new Map<string, typeof activeVariants>();
  const variantById = new Map<string, (typeof activeVariants)[number]>();
  const lowStockCandidates: DashboardLowStockAlertDTO[] = [];

  for (const v of activeVariants) {
    variantById.set(v._id.toString(), v);
    const curr = v.currentStock || 0;
    const min = v.minStockLevel ?? 10;
    availableShirtsCount += curr;
    defectiveShirtsCount += v.defectiveStock || 0;

    if (curr <= min) {
      lowStockProductsCount += 1;
      if (curr <= 0) outOfStockProductsCount += 1;
      const st = activeStyleMap.get(v.productStyleId.toString());
      lowStockCandidates.push({
        _id: v._id.toString(),
        productStyleId: v.productStyleId.toString(),
        styleCode: st?.styleCode ?? "SKU",
        productName: st?.productName ?? "Shirt Style",
        sku: v.sku,
        color: v.color,
        size: v.size,
        currentStock: curr,
        minStockLevel: min,
      });
    }

    const key = `${v.productStyleId.toString()}::${v.color.trim().toLowerCase()}`;
    const arr = variantsByStyleColor.get(key) ?? [];
    arr.push(v);
    variantsByStyleColor.set(key, arr);
  }

  lowStockCandidates.sort((a, b) => a.currentStock - b.currentStock);

  const setsByStyleColor = new Map<string, typeof activeSizeSets>();
  for (const ss of activeSizeSets) {
    const key = `${ss.productStyleId.toString()}::${ss.color.trim().toLowerCase()}`;
    const arr = setsByStyleColor.get(key) ?? [];
    arr.push(ss);
    setsByStyleColor.set(key, arr);
  }

  let completeSetsAvailable = 0;
  for (const [key, groupVariants] of variantsByStyleColor.entries()) {
    const groupSets = setsByStyleColor.get(key) ?? [];
    if (groupSets.length === 0) continue;
    const breakdown = calculateColourSetInventoryBreakdown({
      variants: groupVariants.map((v) => ({
        productVariantId: v._id.toString(),
        size: v.size,
        currentStock: v.currentStock || 0,
        isVariantActive: true,
      })),
      sizeSets: groupSets.map((ss) => ({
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
    completeSetsAvailable += breakdown.completeSetsAvailable;
  }

  // 2. Today's Sales, Today's Invoices, Monthly Gross Profit, Last 7 Days & Last 6 Months
  const todayStartMs = todayRange.startDate?.getTime() ?? 0;
  const todayEndMs = todayRange.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const monthStartMs = thisMonthRange.startDate?.getTime() ?? 0;
  const monthEndMs = thisMonthRange.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const sevenDayStartMs = sevenDaysAgo.getTime();
  const sevenDayEndMs = endOfToday.getTime();

  let todaysSalesPaise = 0;
  let todaysInvoicesCount = 0;
  let todaysPiecesSold = 0;

  let monthNetSalesPaise = 0;
  let monthCogsSoldPaise = 0;
  let monthRestockedCogsPaise = 0;

  // Build 7-day map zero-filled
  const dailyMap = new Map<string, DailySalesPointDTO>();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(sevenDaysAgo.getTime());
    d.setUTCDate(d.getUTCDate() + i);
    const key = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    dailyMap.set(key, {
      dateKey: key,
      label: formatDayShortLabel(key),
      netSalesPaise: 0,
      invoiceCount: 0,
      piecesSold: 0,
    });
  }

  // Build 6-month map zero-filled
  const monthlyMap = new Map<
    string,
    {
      monthKey: string;
      label: string;
      netSalesPaise: number;
      cogsPaise: number;
      invoiceCount: number;
      piecesSold: number;
    }
  >();
  for (let i = 0; i < 6; i += 1) {
    const mDate = new Date(
      Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth() - 5 + i, 1)
    );
    const monthKey = `${mDate.getUTCFullYear()}-${pad2(mDate.getUTCMonth() + 1)}`;
    monthlyMap.set(monthKey, {
      monthKey,
      label: formatMonthShortLabel(monthKey),
      netSalesPaise: 0,
      cogsPaise: 0,
      invoiceCount: 0,
      piecesSold: 0,
    });
  }

  for (const inv of sixMonthInvoices) {
    const dt = new Date(inv.invoiceDate);
    const ts = dt.getTime();
    const ymd = dt.toISOString().slice(0, 10);
    const ym = ymd.slice(0, 7);

    if (ts >= todayStartMs && ts <= todayEndMs) {
      todaysSalesPaise += inv.subtotalTaxablePaise || 0;
      todaysInvoicesCount += 1;
      todaysPiecesSold += inv.totalPieces || 0;
    }
    if (ts >= monthStartMs && ts <= monthEndMs) {
      monthNetSalesPaise += inv.subtotalTaxablePaise || 0;
      monthCogsSoldPaise += inv.totalCogsPaise || 0;
    }
    if (ts >= sevenDayStartMs && ts <= sevenDayEndMs) {
      const bucket = dailyMap.get(ymd);
      if (bucket) {
        bucket.netSalesPaise += inv.subtotalTaxablePaise || 0;
        bucket.invoiceCount += 1;
        bucket.piecesSold += inv.totalPieces || 0;
      }
    }
    const mBucket = monthlyMap.get(ym);
    if (mBucket) {
      mBucket.netSalesPaise += inv.subtotalTaxablePaise || 0;
      mBucket.cogsPaise += inv.totalCogsPaise || 0;
      mBucket.invoiceCount += 1;
      mBucket.piecesSold += inv.totalPieces || 0;
    }
  }

  for (const ret of sixMonthReturns) {
    const dt = new Date(ret.returnDate);
    const ts = dt.getTime();
    const ymd = dt.toISOString().slice(0, 10);
    const ym = ymd.slice(0, 7);

    let restockedCost = 0;
    for (const item of ret.items ?? []) {
      if (item.restockable) {
        restockedCost += (item.costPerPiecePaise || 0) * (item.returnedQty || 0);
      }
    }

    if (ts >= todayStartMs && ts <= todayEndMs) {
      todaysSalesPaise -= ret.subtotalTaxablePaise || 0;
    }
    if (ts >= monthStartMs && ts <= monthEndMs) {
      monthNetSalesPaise -= ret.subtotalTaxablePaise || 0;
      monthRestockedCogsPaise += restockedCost;
    }
    if (ts >= sevenDayStartMs && ts <= sevenDayEndMs) {
      const bucket = dailyMap.get(ymd);
      if (bucket) {
        bucket.netSalesPaise -= ret.subtotalTaxablePaise || 0;
      }
    }
    const mBucket = monthlyMap.get(ym);
    if (mBucket) {
      mBucket.netSalesPaise -= ret.subtotalTaxablePaise || 0;
      mBucket.cogsPaise -= restockedCost;
    }
  }

  const monthNetCogsPaise = monthCogsSoldPaise - monthRestockedCogsPaise;
  const monthlyGrossProfitPaise = monthNetSalesPaise - monthNetCogsPaise;
  const monthlyGrossMarginPct =
    monthNetSalesPaise > 0
      ? round2((monthlyGrossProfitPaise / monthNetSalesPaise) * 100)
      : 0;

  const dailySalesLast7Days = canViewSales ? Array.from(dailyMap.values()) : [];
  const monthlySalesLast6Months: MonthlySalesPointDTO[] = canViewSales
    ? Array.from(monthlyMap.values()).map((m) => ({
        monthKey: m.monthKey,
        label: m.label,
        netSalesPaise: m.netSalesPaise,
        invoiceCount: m.invoiceCount,
        piecesSold: m.piecesSold,
        ...(canViewProfit
          ? { grossProfitPaise: m.netSalesPaise - m.cogsPaise }
          : {}),
      }))
    : [];

  // 3. Product-wise, Top-selling Designs, and Size-wise sales (for selected period)
  const productAccMap = new Map<
    string,
    {
      productStyleId: string;
      styleCode: string;
      productName: string;
      piecesSold: number;
      piecesReturned: number;
      netSalesPaise: number;
      setPieces: number;
      loosePieces: number;
    }
  >();
  const ensureProductAcc = (
    styleId: string,
    styleCode: string,
    productName: string
  ) => {
    let row = productAccMap.get(styleId);
    if (!row) {
      row = {
        productStyleId: styleId,
        styleCode,
        productName,
        piecesSold: 0,
        piecesReturned: 0,
        netSalesPaise: 0,
        setPieces: 0,
        loosePieces: 0,
      };
      productAccMap.set(styleId, row);
    }
    return row;
  };

  const sizeAccMap = new Map<
    string,
    { size: string; netPieces: number; netSalesPaise: number }
  >();
  const ensureSizeAcc = (size: string) => {
    const clean = (size || "STD").trim().toUpperCase();
    let row = sizeAccMap.get(clean);
    if (!row) {
      row = { size: clean, netPieces: 0, netSalesPaise: 0 };
      sizeAccMap.set(clean, row);
    }
    return row;
  };

  for (const inv of selectedInvoices) {
    for (const sl of inv.sizeSetLines ?? []) {
      const sid = sl.productStyleId.toString();
      const prod = ensureProductAcc(sid, sl.styleCode, sl.productName);
      prod.piecesSold += sl.totalPieces || 0;
      prod.setPieces += sl.totalPieces || 0;
      prod.netSalesPaise += sl.taxableAmountPaise || 0;

      const totalQtyInLine = Math.max(1, sl.totalPieces || 1);
      const breakdown = sl.variantBreakdown ?? [];
      let distributedTaxable = 0;
      breakdown.forEach((vb, idx) => {
        const sRow = ensureSizeAcc(vb.size);
        sRow.netPieces += vb.totalQty || 0;
        const share =
          idx === breakdown.length - 1
            ? (sl.taxableAmountPaise || 0) - distributedTaxable
            : Math.round(
                ((sl.taxableAmountPaise || 0) * (vb.totalQty || 0)) /
                  totalQtyInLine
              );
        distributedTaxable += share;
        sRow.netSalesPaise += share;
      });
    }

    for (const ll of inv.looseLines ?? []) {
      const sid = ll.productStyleId.toString();
      const prod = ensureProductAcc(sid, ll.styleCode, ll.productName);
      prod.piecesSold += ll.quantity || 0;
      prod.loosePieces += ll.quantity || 0;
      prod.netSalesPaise += ll.taxableAmountPaise || 0;

      const sRow = ensureSizeAcc(ll.size);
      sRow.netPieces += ll.quantity || 0;
      sRow.netSalesPaise += ll.taxableAmountPaise || 0;
    }
  }

  for (const ret of selectedReturns) {
    for (const item of ret.items ?? []) {
      const variant = variantById.get(item.productVariantId.toString());
      const styleId = variant
        ? variant.productStyleId.toString()
        : item.productName;
      const st = variant ? activeStyleMap.get(styleId) : undefined;
      const prod = ensureProductAcc(
        styleId,
        st?.styleCode ?? "RET",
        item.productName || st?.productName || "Returned Style"
      );
      prod.piecesReturned += item.returnedQty || 0;
      prod.netSalesPaise -= item.taxableAmountPaise || 0;

      const sRow = ensureSizeAcc(item.size);
      sRow.netPieces -= item.returnedQty || 0;
      sRow.netSalesPaise -= item.taxableAmountPaise || 0;
    }
  }

  const totalProdRevenue = Math.max(
    1,
    Array.from(productAccMap.values()).reduce(
      (s, r) => s + Math.max(0, r.netSalesPaise),
      0
    )
  );
  const productWiseSales: DashboardProductSalesItemDTO[] = canViewSales
    ? Array.from(productAccMap.values())
        .map((r) => ({
          productStyleId: r.productStyleId,
          styleCode: r.styleCode,
          productName: r.productName,
          piecesSold: r.piecesSold,
          netPieces: r.piecesSold - r.piecesReturned,
          netSalesPaise: r.netSalesPaise,
          sharePct:
            r.netSalesPaise > 0
              ? round2((r.netSalesPaise / totalProdRevenue) * 100)
              : 0,
          setPieces: r.setPieces,
          loosePieces: r.loosePieces,
        }))
        .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
    : [];

  const topSellingDesigns: DashboardProductSalesItemDTO[] = canViewSales
    ? [...productWiseSales]
        .sort((a, b) =>
          b.netPieces !== a.netPieces
            ? b.netPieces - a.netPieces
            : b.netSalesPaise - a.netSalesPaise
        )
        .slice(0, 6)
    : [];

  const totalSizePieces = Math.max(
    1,
    Array.from(sizeAccMap.values()).reduce(
      (s, r) => s + Math.max(0, r.netPieces),
      0
    )
  );
  const sizeWiseSales: DashboardSizeSalesItemDTO[] = canViewSales
    ? Array.from(sizeAccMap.values())
        .map((r) => ({
          size: r.size,
          netPieces: r.netPieces,
          netSalesPaise: r.netSalesPaise,
          sharePct:
            r.netPieces > 0
              ? round2((r.netPieces / totalSizePieces) * 100)
              : 0,
        }))
        .sort((a, b) =>
          compareShirtSizes(a.size, b.size, settings.defaultSizes)
        )
    : [];

  // 4. Expense distribution (strictly gated by expenses:view)
  const expMap = new Map<
    string,
    { category: string; label: string; amountPaise: number; voucherCount: number }
  >();
  let totalExpPaise = 0;
  for (const exp of selectedExpenses) {
    const canon = normalizeExpenseCategory(exp.category);
    totalExpPaise += exp.amountPaise || 0;
    const prev = expMap.get(canon) ?? {
      category: canon,
      label: getExpenseCategoryLabel(canon),
      amountPaise: 0,
      voucherCount: 0,
    };
    prev.amountPaise += exp.amountPaise || 0;
    prev.voucherCount += 1;
    expMap.set(canon, prev);
  }
  const expenseDistribution: DashboardExpenseSliceDTO[] = canViewExpenses
    ? Array.from(expMap.values())
        .map((e) => ({
          ...e,
          sharePct:
            totalExpPaise > 0
              ? round2((e.amountPaise / totalExpPaise) * 100)
              : 0,
        }))
        .sort((a, b) => b.amountPaise - a.amountPaise)
    : [];

  // 5. Recent Activity streams
  const combinedPayments: DashboardRecentPaymentDTO[] = [
    ...recentCustomerReceipts.map((r) => ({
      _id: `rcp-${r._id.toString()}`,
      number: r.receiptNumber,
      partyName: r.customerName,
      direction: "IN" as const,
      paymentMode: r.paymentMode,
      amountPaise: r.amountPaise,
      date: r.receiptDate.toISOString(),
      href: `/customers/${r.customerId.toString()}`,
    })),
    ...recentSupplierPayments.map((p) => ({
      _id: `pay-${p._id.toString()}`,
      number: p.paymentNumber,
      partyName: p.supplierName,
      direction: "OUT" as const,
      paymentMode: p.paymentMode,
      amountPaise: p.amountPaise,
      date: p.paymentDate.toISOString(),
      href: `/suppliers/${p.supplierId.toString()}`,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 6);

  // 6. Operational Alerts (5 streams)
  const overdueByCustomer = new Map<string, number>();
  for (const inv of overdueCustomerInvoices) {
    const cid = inv.customerId.toString();
    overdueByCustomer.set(
      cid,
      (overdueByCustomer.get(cid) ?? 0) + (inv.balanceDuePaise || 0)
    );
  }

  const pendingProductionOrders: DashboardPendingProductionAlertDTO[] = openJobOrders
    .slice(0, 6)
    .map((ord) => {
      const dueTs = ord.expectedReturnDate
        ? new Date(ord.expectedReturnDate).getTime()
        : null;
      const isOverdue =
        Boolean(dueTs && dueTs < now.getTime()) && ord.status !== "DRAFT";
      return {
        _id: ord._id.toString(),
        challanNumber: ord.challanNumber,
        jobWorkerName: ord.jobWorkerName,
        productName: ord.productName,
        primaryColor: ord.primaryColor || "",
        status: ord.status,
        totalPlannedPieces: ord.totalPlannedPieces,
        totalReceivedPieces: ord.totalReceivedPieces,
        pendingPieces: Math.max(
          0,
          ord.totalPlannedPieces - ord.totalReceivedPieces
        ),
        expectedReturnDate: ord.expectedReturnDate
          ? ord.expectedReturnDate.toISOString()
          : null,
        isOverdue,
      };
    });

  // Unprocessed Production Receipts:
  // (a) Dispatched job orders with pending pieces / 0 receipts yet,
  // (b) Posted production receipts with unsettled balancePayablePaise or QC rejects.
  const unprocessedProductionReceipts: DashboardUnprocessedReceiptAlertDTO[] = [];
  if (canViewJobWork) {
    for (const ord of openJobOrders) {
      if (ord.status === "DRAFT") continue;
      const pendingPcs = Math.max(
        0,
        ord.totalPlannedPieces - ord.totalReceivedPieces
      );
      if (pendingPcs <= 0) continue;
      const isZeroReceived = ord.totalReceivedPieces === 0;
      const dueTs = ord.expectedReturnDate
        ? new Date(ord.expectedReturnDate).getTime()
        : null;
      const isOverdue = Boolean(dueTs && dueTs < now.getTime());
      unprocessedProductionReceipts.push({
        id: `jw-await-${ord._id.toString()}`,
        kind: "AWAITING_RECEIPT",
        title: `${ord.challanNumber} • ${ord.productName}`,
        subtitle: `${ord.jobWorkerName} — ${
          isZeroReceived
            ? `0/${ord.totalPlannedPieces} pcs received (awaiting 1st receipt)`
            : `${pendingPcs} pcs still pending receipt`
        }`,
        badgeText: isOverdue
          ? "Overdue Receipt"
          : isZeroReceived
            ? "Awaiting Receipt"
            : "Partial Pending",
        severity: isOverdue ? "danger" : "warning",
        href: `/job-work/${ord._id.toString()}`,
        date: (
          ord.expectedReturnDate ??
          ord.issueDate ??
          ord.createdAt
        ).toISOString(),
      });
    }

    for (const rec of openProductionReceipts) {
      if (rec.balancePayablePaise > 0) {
        unprocessedProductionReceipts.push({
          id: `prd-due-${rec._id.toString()}`,
          kind: "UNSETTLED_RECEIPT",
          title: `${rec.receiptNumber} (${rec.challanNumber})`,
          subtitle: `${rec.jobWorkerName} — stitching balance ₹${Math.round(rec.balancePayablePaise / 100).toLocaleString("en-IN")} pending settlement`,
          badgeText: "Payment Pending",
          severity: "warning",
          href: `/job-work/${rec.jobWorkOrderId.toString()}`,
          date: rec.receiptDate.toISOString(),
        });
      } else if (rec.totalRejectedPieces > 0) {
        unprocessedProductionReceipts.push({
          id: `prd-qc-${rec._id.toString()}`,
          kind: "QC_REJECTED",
          title: `${rec.receiptNumber} (${rec.challanNumber})`,
          subtitle: `${rec.jobWorkerName} — ${rec.totalRejectedPieces} rejected pcs logged in QC`,
          badgeText: `${rec.totalRejectedPieces} QC Rejected`,
          severity: "danger",
          href: `/job-work/${rec.jobWorkOrderId.toString()}`,
          date: rec.receiptDate.toISOString(),
        });
      }
    }
  }

  return {
    financial,
    summary: {
      todaysSalesPaise: canViewSales ? todaysSalesPaise : null,
      todaysInvoicesCount: canViewSales ? todaysInvoicesCount : null,
      todaysPiecesSold: canViewSales ? todaysPiecesSold : null,
      totalOutstandingPaise: financial.customerOutstandingPaise,
      pendingCustomersCount: financial.pendingCustomersCount,
      availableShirtsCount,
      defectiveShirtsCount,
      completeSetsAvailable,
      monthlyGrossProfitPaise: canViewProfit ? monthlyGrossProfitPaise : null,
      monthlyGrossMarginPct: canViewProfit ? monthlyGrossMarginPct : null,
      monthlyNetSalesPaise: canViewSales ? monthNetSalesPaise : null,
      lowStockProductsCount,
      outOfStockProductsCount,
      activeProductsCount: activeProducts.length,
      activeSkusCount: activeVariants.length,
      activeSizeSetsCount: activeSizeSets.length,
    },
    permissions: {
      canViewSales,
      canViewProfit,
      canViewExpenses,
      canViewCustomerOutstanding,
      canViewSupplierOutstanding,
      canViewRawMaterials,
      canViewPurchases,
      canViewJobWork,
      canViewBilling,
      canViewInventory,
      canViewReports,
      canViewAudit,
      canManageUsers,
      canViewSettings,
    },
    charts: {
      dailySalesLast7Days,
      monthlySalesLast6Months,
      productWiseSales,
      topSellingDesigns,
      sizeWiseSales,
      expenseDistribution,
    },
    recentActivity: {
      recentInvoices: recentInvoices.map((inv) => ({
        _id: inv._id.toString(),
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        totalPieces: inv.totalPieces,
        grandTotalPaise: inv.grandTotalPaise,
        balanceDuePaise: inv.balanceDuePaise,
        paymentStatus: inv.paymentStatus,
        invoiceDate: inv.invoiceDate.toISOString(),
      })),
      recentPayments: combinedPayments,
      recentProductionReceipts: recentProductionReceipts.map((rec) => ({
        _id: rec._id.toString(),
        receiptNumber: rec.receiptNumber,
        jobWorkOrderId: rec.jobWorkOrderId.toString(),
        challanNumber: rec.challanNumber,
        jobWorkerName: rec.jobWorkerName,
        acceptedPieces: rec.totalAcceptedPieces,
        rejectedPieces: rec.totalRejectedPieces,
        receiptDate: rec.receiptDate.toISOString(),
      })),
      recentPurchases: recentPurchases.map((pur) => ({
        _id: pur._id.toString(),
        purchaseNumber: pur.purchaseNumber,
        supplierName: pur.supplierName,
        grandTotalPaise: pur.grandTotalPaise,
        balancePayablePaise: pur.balancePayablePaise,
        purchaseDate: pur.purchaseDate.toISOString(),
      })),
      importantStockMovements: recentMovements.map((m) => ({
        _id: m._id.toString(),
        itemType: m.itemType,
        skuLabel: m.skuLabel,
        color: m.color || "",
        size: m.size || "",
        movementType: m.movementType,
        quantityDelta: m.quantityDelta,
        balanceAfter: m.balanceAfter,
        unit: m.unit,
        referenceNumber: m.referenceNumber || "",
        referenceHref: resolveMovementReferenceHref(
          m.referenceType,
          m.referenceId?.toString()
        ),
        createdAt: m.createdAt.toISOString(),
      })),
    },
    alerts: {
      lowStockSizes: lowStockCandidates.slice(0, 8),
      pendingProductionOrders,
      unpaidCustomerBalances: unpaidCustomerRows.map((c) => ({
        _id: c._id.toString(),
        shopName: c.shopName,
        village: c.village || "",
        phone: c.phone || "",
        outstandingBalancePaise: c.outstandingBalancePaise,
        overdueAmountPaise: overdueByCustomer.get(c._id.toString()) ?? 0,
      })),
      outstandingSupplierPayments: outstandingSuppliers.map((s) => ({
        _id: s._id.toString(),
        name: s.name,
        partyType: s.partyType,
        city: s.city || "",
        outstandingPayablePaise: s.outstandingPayablePaise,
      })),
      unprocessedProductionReceipts: unprocessedProductionReceipts.slice(0, 8),
    },
  };
}
