import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  Factory,
  FileSpreadsheet,
  IndianRupee,
  Layers,
  PackageCheck,
  PlusCircle,
  ReceiptText,
  Settings,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatPaiseINR,
} from "@/lib/format";
import { getRoleLabel, hasPermission } from "@/lib/auth/permissions";
import type { OperationalDashboardSnapshotDTO } from "@/services/dashboard.service";
import type { UserRole } from "@/types/next-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { cn } from "@/lib/utils";

export interface DashboardOverviewProps {
  actorName: string;
  actorRole: UserRole;
  companyName: string;
  invoicePrefix: string;
  defaultSizes: string[];
  showSetupBanner?: boolean;
  snapshot: OperationalDashboardSnapshotDTO;
  activeUsersCount: number | null;
  totalAuditCount: number | null;
  recentLogs: Array<{
    _id: string;
    action: string;
    summary: string;
    actorName: string;
    actorUsername: string;
    entityType: string;
    createdAt: string;
  }>;
}

const DASHBOARD_PERIOD_LINKS = [
  { key: "TODAY", label: "Today" },
  { key: "THIS_MONTH", label: "This Month" },
  { key: "FINANCIAL_YEAR", label: "This FY" },
  { key: "ALL_TIME", label: "All Time" },
] as const;

export function DashboardOverview(props: DashboardOverviewProps) {
  const { snapshot, actorRole } = props;
  const { financial, summary, permissions, charts, recentActivity, alerts } =
    snapshot;
  const fp = financial.permissions;

  const canCreateBill = hasPermission(actorRole, "billing:create");
  const canManageProducts = hasPermission(actorRole, "products:manage");
  const canManageRawMaterials = hasPermission(actorRole, "rawMaterials:manage");
  const canManageJobWork = hasPermission(actorRole, "jobWork:manage");
  const canManageCustomers = hasPermission(actorRole, "customers:manage");
  const canRecordPayment = hasPermission(actorRole, "payments:record");
  const canManageExpenses = hasPermission(actorRole, "expenses:manage");

  const quickActions = [
    canCreateBill && {
      label: "New Invoice",
      href: "/billing",
      icon: ReceiptText,
      primary: true,
    },
    canManageProducts && {
      label: "Add Product",
      href: "/products",
      icon: Shirt,
    },
    canManageRawMaterials && {
      label: "Add Raw Material",
      href: "/raw-materials",
      icon: Layers,
    },
    canManageJobWork && {
      label: "Create Job Work Order",
      href: "/job-work",
      icon: Factory,
    },
    canManageJobWork && {
      label: "Receive Production",
      href: "/job-work?tab=orders",
      icon: ClipboardCheck,
    },
    canManageCustomers && {
      label: "Add Customer",
      href: "/customers",
      icon: UserPlus,
    },
    canRecordPayment && {
      label: "Record Payment",
      href: "/outstanding",
      icon: CreditCard,
    },
    canManageExpenses && {
      label: "Add Expense",
      href: "/expenses",
      icon: Wallet,
    },
  ].filter(Boolean) as Array<{
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    primary?: boolean;
  }>;

  const totalAlertCount =
    alerts.lowStockSizes.length +
    alerts.pendingProductionOrders.length +
    alerts.unpaidCustomerBalances.length +
    alerts.outstandingSupplierPayments.length +
    alerts.unprocessedProductionReceipts.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        description={`${props.companyName} • Signed in as ${props.actorName} (${getRoleLabel(actorRole)})`}
        actions={
          <>
            {fp.canViewReports && (
              <Button asChild variant="secondary" size="sm">
                <Link href="/reports">
                  <BarChart3 className="h-4 w-4" />
                  Reports &amp; P&amp;L
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link href="/settings">
                <Settings className="h-4 w-4 text-[#718096]" />
                {permissions.canManageUsers ? "Settings & Users" : "My Security"}
              </Link>
            </Button>
          </>
        }
      />

      {props.showSetupBanner && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#69B6E6] bg-[#EAF5FC] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2787C9] text-white">
              <UploadCloud className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#243447]">
                Complete Initial Business Onboarding &amp; Data Import
              </p>
              <p className="text-xs text-[#4A5568]">
                Configure shop GST/logo settings, import existing products, size sets,
                fabric stock, retailers, and supplier opening balances cleanly in one guided wizard.
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="shrink-0">
            <Link href="/setup?onboarding=1">
              Resume Setup Wizard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      {/* Quick Actions Strip */}
      {quickActions.length > 0 && (
        <section aria-label="Quick Actions" className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Quick Actions
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <Link
                  key={act.label}
                  href={act.href}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors shadow-[0_1px_2px_rgba(36,52,71,0.03)]",
                    act.primary
                      ? "border-[#2787C9] bg-[#2787C9] text-white hover:bg-[#1F75B0]"
                      : "border-[#E4ECF2] bg-white text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC] hover:text-[#1B679D]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      act.primary ? "text-white" : "text-[#2787C9]"
                    )}
                  />
                  <span className="truncate">{act.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Top Operational Summary Cards */}
      <section aria-label="Top Summary Cards" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#243447]">
              Live Operational Snapshot
            </h2>
            <p className="text-xs text-[#718096]">
              Today&apos;s billing, receivables, ready shirt stock, complete sets &amp; alerts
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {permissions.canViewSales && summary.todaysSalesPaise !== null && (
            <StatCard
              title="Today's Sales"
              value={formatPaiseINR(summary.todaysSalesPaise)}
              subtitle={`${formatNumber(summary.todaysPiecesSold ?? 0)} shirts sold today (net of returns)`}
              icon={IndianRupee}
              tone="sky"
            />
          )}

          {permissions.canViewSales && summary.todaysInvoicesCount !== null && (
            <StatCard
              title="Today's Invoices"
              value={formatNumber(summary.todaysInvoicesCount)}
              subtitle={
                summary.todaysInvoicesCount > 0
                  ? `${formatNumber(summary.todaysPiecesSold ?? 0)} pcs dispatched today`
                  : "No wholesale invoices issued today"
              }
              icon={ReceiptText}
              tone="sky"
            />
          )}

          {permissions.canViewCustomerOutstanding &&
            summary.totalOutstandingPaise !== null && (
              <StatCard
                title="Total Outstanding"
                value={formatPaiseINR(summary.totalOutstandingPaise)}
                subtitle={`${formatNumber(summary.pendingCustomersCount ?? 0)} retail shops with due balance`}
                icon={Banknote}
                tone={
                  summary.totalOutstandingPaise > 0 ? "warning" : "success"
                }
              />
            )}

          <StatCard
            title="Available Shirts"
            value={`${formatNumber(summary.availableShirtsCount)} pcs`}
            subtitle={`${formatNumber(summary.activeProductsCount)} styles • ${formatNumber(summary.activeSkusCount)} SKUs${summary.defectiveShirtsCount > 0 ? ` • ${summary.defectiveShirtsCount} defective` : ""}`}
            icon={Shirt}
            tone="sky"
          />

          <StatCard
            title="Complete Sets Available"
            value={formatNumber(summary.completeSetsAvailable)}
            subtitle={`Across ${formatNumber(summary.activeSizeSetsCount)} active size-set ratios`}
            icon={Layers}
            tone={summary.completeSetsAvailable > 0 ? "success" : "neutral"}
          />

          {permissions.canViewProfit &&
            summary.monthlyGrossProfitPaise !== null && (
              <StatCard
                title="Monthly Gross Profit"
                value={formatPaiseINR(summary.monthlyGrossProfitPaise)}
                subtitle={`${summary.monthlyGrossMarginPct ?? 0}% margin this month (Net Sales − COGS)`}
                icon={
                  summary.monthlyGrossProfitPaise >= 0
                    ? TrendingUp
                    : TrendingDown
                }
                tone={
                  summary.monthlyGrossProfitPaise >= 0 ? "success" : "danger"
                }
              />
            )}

          <StatCard
            title="Low Stock Products"
            value={formatNumber(summary.lowStockProductsCount)}
            subtitle={
              summary.lowStockProductsCount > 0
                ? `${formatNumber(summary.outOfStockProductsCount)} out of stock • needs restock`
                : "All active SKUs exceed minimum levels"
            }
            icon={AlertTriangle}
            tone={summary.lowStockProductsCount > 0 ? "warning" : "success"}
          />
        </div>
      </section>

      {/* Period Financial & Inventory Accounting Strip */}
      <section className="space-y-3" aria-label="Period Accounting Summary">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#243447]">
              Period Financial &amp; Valuation Summary
            </h2>
            <p className="text-xs text-[#718096]">
              Metrics for{" "}
              <span className="font-medium text-[#243447]">
                {financial.dateRange.label}
              </span>{" "}
              (excluding GST)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {DASHBOARD_PERIOD_LINKS.map((item) => {
              const active = financial.dateRange.preset === item.key;
              return (
                <Link
                  key={item.key}
                  href={`/dashboard?range=${item.key}`}
                  className={cn(
                    "inline-flex min-h-9 items-center rounded-lg border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                      : "border-[#E4ECF2] bg-white text-[#718096] hover:bg-[#F7FAFC] hover:text-[#243447]"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {fp.canViewSales && financial.totalSalesPaise !== null && (
            <StatCard
              title="Period Net Sales"
              value={formatPaiseINR(financial.totalSalesPaise)}
              subtitle={`${financial.invoiceCount ?? 0} invoices • Disc ${formatPaiseINR(financial.salesDiscountsPaise ?? 0)} • Ret ${formatPaiseINR(financial.salesReturnsPaise ?? 0)}`}
              icon={IndianRupee}
              tone="sky"
            />
          )}

          {fp.canViewProfit && financial.totalCogsPaise !== null && (
            <StatCard
              title="Cost of Goods Sold"
              value={formatPaiseINR(financial.totalCogsPaise)}
              subtitle="Recorded cost of shirts sold less restocked returns"
              icon={PackageCheck}
              tone="neutral"
            />
          )}

          {fp.canViewExpenses && financial.totalExpensesPaise !== null && (
            <StatCard
              title="Operating Expenses"
              value={formatPaiseINR(financial.totalExpensesPaise)}
              subtitle={`${financial.expenseCount ?? 0} posted vouchers (excludes fabric & vendor settlements)`}
              icon={Wallet}
              tone="warning"
            />
          )}

          {fp.canViewProfit && financial.netProfitPaise !== null && (
            <StatCard
              title="Period Net Profit"
              value={formatPaiseINR(financial.netProfitPaise)}
              subtitle={`${financial.netMarginPct ?? 0}% net margin (Gross Profit − OPEX)`}
              icon={financial.netProfitPaise >= 0 ? TrendingUp : TrendingDown}
              tone={financial.netProfitPaise >= 0 ? "success" : "danger"}
            />
          )}

          {fp.canViewSupplierOutstanding &&
            financial.supplierOutstandingPaise !== null && (
              <StatCard
                title="Supplier Outstanding"
                value={formatPaiseINR(financial.supplierOutstandingPaise)}
                subtitle={`${financial.pendingSuppliersCount ?? 0} mills & job workers payable`}
                icon={FileSpreadsheet}
                tone={
                  financial.supplierOutstandingPaise > 0 ? "warning" : "success"
                }
              />
            )}

          <StatCard
            title={
              fp.canViewInventoryCost &&
              financial.inventoryValuation.totalCostPaise !== null
                ? "Inventory Valuation"
                : "Finished Stock Value"
            }
            value={
              fp.canViewInventoryCost &&
              financial.inventoryValuation.totalCostPaise !== null
                ? formatPaiseINR(financial.inventoryValuation.totalCostPaise)
                : formatPaiseINR(
                    financial.inventoryValuation.finishedGoodsWholesalePaise
                  )
            }
            subtitle={
              fp.canViewInventoryCost &&
              financial.inventoryValuation.totalCostPaise !== null
                ? `FG ${formatPaiseINR(financial.inventoryValuation.finishedGoodsSellableCostPaise ?? 0)} + RM ${formatPaiseINR(financial.inventoryValuation.rawMaterialsCostPaise ?? 0)} • Wholesale ${formatPaiseINR(financial.inventoryValuation.finishedGoodsWholesalePaise)}`
                : `${formatNumber(financial.inventoryValuation.totalFinishedPieces)} sellable pcs wholesale value`
            }
            icon={Boxes}
            tone="sky"
          />

          {permissions.canManageUsers && props.activeUsersCount !== null && (
            <StatCard
              title="Staff & Audit Trail"
              value={`${formatNumber(props.activeUsersCount)} active`}
              subtitle={`${formatNumber(props.totalAuditCount ?? 0)} recorded audit events`}
              icon={Users}
              tone="neutral"
            />
          )}
        </div>
      </section>

      {/* Business Overview (6 Real MongoDB Charts) */}
      <DashboardCharts
        periodLabel={financial.dateRange.label}
        canViewSales={permissions.canViewSales}
        canViewProfit={permissions.canViewProfit}
        canViewExpenses={permissions.canViewExpenses}
        dailySalesLast7Days={charts.dailySalesLast7Days}
        monthlySalesLast6Months={charts.monthlySalesLast6Months}
        productWiseSales={charts.productWiseSales}
        topSellingDesigns={charts.topSellingDesigns}
        sizeWiseSales={charts.sizeWiseSales}
        expenseDistribution={charts.expenseDistribution}
      />

      {/* Operational Alerts (5 Streams, RBAC-scoped) */}
      <section aria-label="Operational Alerts" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#243447]">
              Operational Alerts
            </h2>
            <p className="text-xs text-[#718096]">
              Low-stock sizes, pending production batches, unpaid balances &amp; receipts needing attention
            </p>
          </div>
          <Badge variant={totalAlertCount > 0 ? "warning" : "success"}>
            {totalAlertCount > 0
              ? `${totalAlertCount} action items`
              : "All operations clear"}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {/* Alert 1: Low-Stock Sizes */}
          <SectionCard
            title={`Low-Stock Sizes (${alerts.lowStockSizes.length})`}
            description="Variants at or below minimum threshold"
            icon={alerts.lowStockSizes.length > 0 ? AlertTriangle : CheckCircle2}
            action={
              permissions.canViewInventory ? (
                <Link
                  href="/inventory?tab=low-stock"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Inventory <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : undefined
            }
          >
            {alerts.lowStockSizes.length === 0 ? (
              <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                All active sizes are above minimum stock levels.
              </p>
            ) : (
              <div className="divide-y divide-[#E4ECF2]">
                {alerts.lowStockSizes.slice(0, 5).map((v) => (
                  <div
                    key={v._id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/inventory/${v.productStyleId}`}
                        className="block truncate font-mono text-xs font-semibold text-[#1B679D] hover:underline"
                      >
                        {v.sku}
                      </Link>
                      <p className="truncate text-xs text-[#718096]">
                        {v.productName} • {v.color} ({v.size})
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-[#243447]">
                        {v.currentStock}/{v.minStockLevel}
                      </span>
                      <StatusBadge
                        status={
                          v.currentStock <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK"
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Alert 2: Pending Production Orders */}
          {permissions.canViewJobWork && (
            <SectionCard
              title={`Pending Production Orders (${alerts.pendingProductionOrders.length})`}
              description="Open job-work batches & expected completions"
              icon={Factory}
              action={
                <Link
                  href="/job-work?tab=orders"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Job Work <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {alerts.pendingProductionOrders.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No pending or overdue production batches.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {alerts.pendingProductionOrders.slice(0, 5).map((ord) => (
                    <div
                      key={ord._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/job-work/${ord._id}`}
                          className="block truncate font-mono text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {ord.challanNumber} • {ord.productName}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {ord.jobWorkerName} • {ord.pendingPieces} pcs left
                          {ord.expectedReturnDate
                            ? ` • Due ${formatDate(ord.expectedReturnDate)}`
                            : ""}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <Badge
                          variant={ord.isOverdue ? "danger" : "warning"}
                        >
                          {ord.isOverdue ? "Overdue" : ord.status.replaceAll("_", " ")}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Alert 3: Unprocessed Production Receipts */}
          {permissions.canViewJobWork && (
            <SectionCard
              title={`Unprocessed Production Receipts (${alerts.unprocessedProductionReceipts.length})`}
              description="Dispatched lots awaiting receipt or unsettled worker bills"
              icon={ClipboardCheck}
              action={
                <Link
                  href="/job-work?tab=orders"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Receive <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {alerts.unprocessedProductionReceipts.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No pending or unsettled production receipts.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {alerts.unprocessedProductionReceipts.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={item.href}
                          className="block truncate text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {item.title}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {item.subtitle}
                        </p>
                      </div>
                      <Badge
                        variant={
                          item.severity === "danger" ? "danger" : "warning"
                        }
                        className="shrink-0"
                      >
                        {item.badgeText}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Alert 4: Unpaid Customer Balances */}
          {permissions.canViewCustomerOutstanding && (
            <SectionCard
              title={`Unpaid Customer Balances (${alerts.unpaidCustomerBalances.length})`}
              description="Retail shops with pending wholesale receivables"
              icon={Banknote}
              action={
                <Link
                  href="/outstanding"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Collect <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {alerts.unpaidCustomerBalances.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  All customer accounts are settled.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {alerts.unpaidCustomerBalances.slice(0, 5).map((cust) => (
                    <div
                      key={cust._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/customers/${cust._id}`}
                          className="block truncate text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {cust.shopName}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {cust.village ? `${cust.village} • ` : ""}
                          {cust.phone}
                          {cust.overdueAmountPaise > 0
                            ? ` • Overdue ${formatPaiseINR(cust.overdueAmountPaise, false)}`
                            : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-bold tabular-nums text-[#D99B32]">
                        {formatPaiseINR(cust.outstandingBalancePaise, false)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Alert 5: Outstanding Supplier Payments */}
          {permissions.canViewSupplierOutstanding && (
            <SectionCard
              title={`Outstanding Supplier Payments (${alerts.outstandingSupplierPayments.length})`}
              description="Pending fabric mill & job-worker payables"
              icon={FileSpreadsheet}
              action={
                <Link
                  href="/suppliers"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Payables <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {alerts.outstandingSupplierPayments.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No pending supplier or job-worker dues.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {alerts.outstandingSupplierPayments.slice(0, 5).map((sup) => (
                    <div
                      key={sup._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/suppliers/${sup._id}`}
                          className="block truncate text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {sup.name}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {sup.partyType.replaceAll("_", " ")}
                          {sup.city ? ` • ${sup.city}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-bold tabular-nums text-[#D99B32]">
                        {formatPaiseINR(sup.outstandingPayablePaise, false)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </section>

      {/* Recent Activity (5 Live Streams, RBAC-scoped) */}
      <section aria-label="Recent Activity" className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#243447]">
            Recent Business Activity
          </h2>
          <p className="text-xs text-[#718096]">
            Latest invoices, receipts, production entries, purchases &amp; stock movements
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {/* Activity 1: Recent Invoices */}
          {permissions.canViewSales && (
            <SectionCard
              title="Recent Invoices"
              description="Latest wholesale bills issued"
              icon={ReceiptText}
              action={
                <Link
                  href="/billing"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Billing <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentActivity.recentInvoices.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No wholesale invoices recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {recentActivity.recentInvoices.map((inv) => (
                    <div
                      key={inv._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/print/invoices/${inv._id}`}
                          className="block truncate font-mono text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {inv.invoiceNumber}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {inv.customerName} • {inv.totalPieces} pcs •{" "}
                          {formatDate(inv.invoiceDate)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-bold tabular-nums text-[#243447]">
                          {formatPaiseINR(inv.grandTotalPaise, false)}
                        </p>
                        <StatusBadge status={inv.paymentStatus} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Activity 2: Recent Payments */}
          {recentActivity.recentPayments.length > 0 ||
          permissions.canViewCustomerOutstanding ? (
            <SectionCard
              title="Recent Payments"
              description="Customer collections & vendor settlements"
              icon={CreditCard}
              action={
                <Link
                  href="/outstanding"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Ledger <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentActivity.recentPayments.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No payment receipts or payouts recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {recentActivity.recentPayments.map((pay) => (
                    <div
                      key={pay._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                            pay.direction === "IN"
                              ? "bg-[#ECF8F3] text-[#229B70]"
                              : "bg-[#FDF6E8] text-[#D99B32]"
                          )}
                        >
                          {pay.direction === "IN" ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={pay.href}
                            className="block truncate text-xs font-semibold text-[#243447] hover:text-[#1B679D]"
                          >
                            {pay.partyName}
                          </Link>
                          <p className="truncate font-mono text-[11px] text-[#718096]">
                            {pay.number} • {pay.paymentMode} •{" "}
                            {formatDate(pay.date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-xs font-bold tabular-nums",
                          pay.direction === "IN"
                            ? "text-[#229B70]"
                            : "text-[#D99B32]"
                        )}
                      >
                        {pay.direction === "IN" ? "+" : "-"}
                        {formatPaiseINR(pay.amountPaise, false)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          ) : null}

          {/* Activity 3: Recent Production Receipts */}
          {permissions.canViewJobWork && (
            <SectionCard
              title="Recent Production Receipts"
              description="Stitched shirt deliveries from job workers"
              icon={ClipboardCheck}
              action={
                <Link
                  href="/job-work"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Production <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentActivity.recentProductionReceipts.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No production receipts posted yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {recentActivity.recentProductionReceipts.map((rec) => (
                    <div
                      key={rec._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/job-work/${rec.jobWorkOrderId}`}
                          className="block truncate font-mono text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {rec.receiptNumber} ({rec.challanNumber})
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {rec.jobWorkerName} • {formatDate(rec.receiptDate)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-bold tabular-nums text-[#229B70]">
                          +{rec.acceptedPieces} pcs
                        </p>
                        {rec.rejectedPieces > 0 && (
                          <p className="text-[11px] font-medium text-[#D9534F]">
                            {rec.rejectedPieces} rejected
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Activity 4: Recent Purchases */}
          {permissions.canViewPurchases && (
            <SectionCard
              title="Recent Fabric Purchases"
              description="Raw material supplier invoices"
              icon={ShoppingCart}
              action={
                <Link
                  href="/purchases"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Purchases <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentActivity.recentPurchases.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No raw material purchases recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {recentActivity.recentPurchases.map((pur) => (
                    <div
                      key={pur._id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href="/purchases"
                          className="block truncate font-mono text-xs font-semibold text-[#1B679D] hover:underline"
                        >
                          {pur.purchaseNumber}
                        </Link>
                        <p className="truncate text-xs text-[#718096]">
                          {pur.supplierName} • {formatDate(pur.purchaseDate)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-bold tabular-nums text-[#243447]">
                          {formatPaiseINR(pur.grandTotalPaise, false)}
                        </p>
                        <p
                          className={cn(
                            "text-[11px] font-medium tabular-nums",
                            pur.balancePayablePaise > 0
                              ? "text-[#D99B32]"
                              : "text-[#229B70]"
                          )}
                        >
                          {pur.balancePayablePaise > 0
                            ? `Due ${formatPaiseINR(pur.balancePayablePaise, false)}`
                            : "Paid"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* Activity 5: Important Stock Movements */}
          {(permissions.canViewInventory || permissions.canViewRawMaterials) && (
            <SectionCard
              className="md:col-span-2 xl:col-span-2"
              title="Important Stock Movements"
              description="Latest fabric issues, production entries, wholesale dispatches & adjustments"
              icon={PlusCircle}
              action={
                <Link
                  href="/inventory?tab=movements"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
                >
                  Stock Ledger <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentActivity.importantStockMovements.length === 0 ? (
                <p className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-5 text-center text-xs text-[#718096]">
                  No stock movements recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4ECF2]">
                  {recentActivity.importantStockMovements.map((m) => (
                    <div
                      key={m._id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default">
                            {m.movementType.replaceAll("_", " ")}
                          </Badge>
                          <span className="truncate font-mono text-xs font-semibold text-[#243447]">
                            {m.skuLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#718096]">
                          {m.color ? `${m.color} ` : ""}
                          {m.size ? `(${m.size}) • ` : ""}
                          {m.referenceHref ? (
                            <Link
                              href={m.referenceHref}
                              className="font-mono text-[#1B679D] hover:underline"
                            >
                              {m.referenceNumber}
                            </Link>
                          ) : (
                            m.referenceNumber || m.itemType.replace("_", " ")
                          )}{" "}
                          • {formatDateTime(m.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p
                          className={cn(
                            "text-xs font-bold",
                            m.quantityDelta >= 0
                              ? "text-[#229B70]"
                              : "text-[#D9534F]"
                          )}
                        >
                          {m.quantityDelta > 0
                            ? `+${m.quantityDelta}`
                            : m.quantityDelta}{" "}
                          {m.unit === "METER" ? "m" : "pcs"}
                        </p>
                        <p className="text-[11px] text-[#718096]">
                          Bal: {m.balanceAfter}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </section>

      {/* Audit Trail — only rendered for roles with audit:view */}
      {permissions.canViewAudit && (
        <SectionCard
          title="Recent Audit Trail"
          description="Authentication, settings & critical transaction audit events"
          icon={ShieldCheck}
          action={
            <Link
              href="/audit-logs"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#1B679D] hover:underline"
            >
              Full audit log <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {props.recentLogs.length === 0 ? (
            <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] py-8 text-center text-sm text-[#718096]">
              No audit events recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E4ECF2]">
              {props.recentLogs.map((log) => (
                <div
                  key={log._id}
                  className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">{log.action}</Badge>
                      <span className="text-sm font-medium text-[#243447]">
                        {log.summary}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#718096]">
                      By {log.actorName} (@{log.actorUsername}) •{" "}
                      {log.entityType}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-xs text-[#718096]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{formatDateTime(log.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
