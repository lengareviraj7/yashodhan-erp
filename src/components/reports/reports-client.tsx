"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Download,
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Wallet,
  Boxes,
  Factory,
  Users,
  Truck,
  CheckCircle2,
  ShieldCheck,
  Calendar,
  Ruler,
  Palette,
  Shirt,
} from "lucide-react";
import {
  ACCOUNTING_DATE_PRESETS,
  type AccountingDatePreset,
  type ReportExportType,
  type SalesGranularity,
} from "@/lib/accounting/constants";
import { formatDate, formatPaiseINR } from "@/lib/format";
import type { BusinessReportsDTO } from "@/services/accounting.service";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  HorizontalDistributionChart,
  SalesTrendBarChart,
} from "@/components/reports/report-charts";

interface ReportsClientProps {
  initialData: BusinessReportsDTO;
}

const GRANULARITY_OPTIONS: ReadonlyArray<{
  value: SalesGranularity;
  label: string;
}> = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

export function ReportsClient({ initialData }: ReportsClientProps) {
  const [data, setData] = useState<BusinessReportsDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [preset, setPreset] = useState<AccountingDatePreset>(
    initialData.dateRange.preset
  );
  const [fromDate, setFromDate] = useState(initialData.dateRange.fromDateStr);
  const [toDate, setToDate] = useState(initialData.dateRange.toDateStr);
  const [granularity, setGranularity] = useState<SalesGranularity>(
    initialData.granularity
  );

  const [activeTab, setActiveTab] = useState<string>(
    initialData.permissions.profitAccess ? "pnl" : "sales"
  );
  const [breakdownSubtab, setBreakdownSubtab] = useState<
    "product" | "size" | "color" | "customer"
  >("product");

  async function fetchReports(overrides?: {
    preset?: AccountingDatePreset;
    from?: string;
    to?: string;
    granularity?: SalesGranularity;
  }) {
    const p = overrides?.preset ?? preset;
    const f = overrides?.from ?? fromDate;
    const t = overrides?.to ?? toDate;
    const g = overrides?.granularity ?? granularity;

    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      qs.set("preset", p);
      qs.set("granularity", g);
      if (p === "CUSTOM") {
        if (f) qs.set("from", f);
        if (t) qs.set("to", t);
      }

      const res = await fetch(`/api/reports?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load financial reports");
      }
      setData(json);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load financial reports"
      );
    } finally {
      setLoading(false);
    }
  }

  function handlePresetSelect(nextPreset: AccountingDatePreset) {
    setPreset(nextPreset);
    if (nextPreset !== "CUSTOM") {
      void fetchReports({ preset: nextPreset });
    }
  }

  function handleGranularityChange(nextGran: SalesGranularity) {
    setGranularity(nextGran);
    void fetchReports({ granularity: nextGran });
  }

  function buildExportHref(type: ReportExportType): string {
    const qs = new URLSearchParams();
    qs.set("type", type);
    qs.set("preset", preset);
    qs.set("granularity", granularity);
    if (preset === "CUSTOM") {
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
    }
    return `/api/reports/export?${qs.toString()}`;
  }

  const perms = data.permissions;
  const pnl = data.pnl;

  const salesTrendChartPoints = useMemo(
    () =>
      data.salesTrends.map((t) => ({
        label: t.label,
        primaryPaise: t.netSalesPaise,
        secondaryPaise: perms.profitAccess ? t.grossProfitPaise ?? 0 : undefined,
      })),
    [data.salesTrends, perms.profitAccess]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts, P&L & Business Reports"
        description={`Audited analytics for ${data.dateRange.label} • Figures strictly computed from live invoices, returns, expenses & stock`}
        actions={
          <>
            {perms.expensesAccess && (
              <Button asChild variant="outline" size="sm">
                <Link href="/expenses">
                  <Wallet className="h-4 w-4 text-[#D99B32]" />
                  Manage Expenses
                </Link>
              </Button>
            )}
            <Button asChild size="sm">
              <a
                href={buildExportHref(
                  perms.profitAccess ? "pnl" : "sales_trend"
                )}
              >
                <Download className="h-4 w-4" />
                Download {perms.profitAccess ? "P&L CSV" : "Sales CSV"}
              </a>
            </Button>
          </>
        }
      />

      {/* Global Date Preset Bar */}
      <SectionCard
        title="Reporting Period Filter"
        description={`Active window: ${data.dateRange.label}${data.dateRange.fromDateStr ? ` (${data.dateRange.fromDateStr} to ${data.dateRange.toDateStr})` : ""}`}
        icon={Calendar}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {ACCOUNTING_DATE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => handlePresetSelect(p.value)}
                disabled={loading}
                className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  preset === p.value
                    ? "border-[#2787C9] bg-[#2787C9] text-white"
                    : "border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#EAF5FC]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === "CUSTOM" && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="rep-from" className="text-xs">
                  From Date
                </Label>
                <Input
                  id="rep-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="rep-to" className="text-xs">
                  To Date
                </Label>
                <Input
                  id="rep-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    void fetchReports({
                      preset: "CUSTOM",
                      from: fromDate,
                      to: toDate,
                    })
                  }
                >
                  {loading ? "Refreshing..." : "Apply Custom Range"}
                </Button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE] px-3 py-2 text-xs font-medium text-[#D9534F]">
              {errorMsg}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Net Sales (Excl. GST)"
          value={formatPaiseINR(data.salesSummary.netSalesPaise)}
          subtitle={`${data.salesSummary.invoiceCount} bills • ${data.salesSummary.netPiecesSold.toLocaleString("en-IN")} net shirts`}
          icon={IndianRupee}
          tone="sky"
        />
        {perms.profitAccess && pnl ? (
          <StatCard
            title="Gross Profit"
            value={formatPaiseINR(pnl.grossProfitPaise)}
            subtitle={`${pnl.grossMarginPct}% margin • COGS ${formatPaiseINR(pnl.netCogsPaise)}`}
            icon={TrendingUp}
            tone={pnl.grossProfitPaise >= 0 ? "success" : "danger"}
          />
        ) : (
          <StatCard
            title="Net GST Liability"
            value={formatPaiseINR(data.salesSummary.netGstLiabilityPaise)}
            subtitle="Tax collected less return reversals"
            icon={BarChart3}
            tone="neutral"
          />
        )}
        {perms.expensesAccess && (
          <StatCard
            title="Operating Expenses"
            value={formatPaiseINR(data.salesSummary.operatingExpensesPaise ?? 0)}
            subtitle="Posted expense vouchers across 10 categories"
            icon={Wallet}
            tone="warning"
          />
        )}
        {perms.profitAccess && pnl ? (
          <StatCard
            title="Net Profit"
            value={formatPaiseINR(pnl.netProfitPaise)}
            subtitle={`${pnl.netMarginPct}% net margin • Gross Profit − OPEX`}
            icon={pnl.netProfitPaise >= 0 ? TrendingUp : TrendingDown}
            tone={pnl.netProfitPaise >= 0 ? "success" : "danger"}
          />
        ) : (
          <StatCard
            title="Stock Valuation (Wholesale)"
            value={formatPaiseINR(
              data.inventoryValuation.summary.finishedWholesaleValuePaise
            )}
            subtitle={`${data.inventoryValuation.summary.totalSellablePieces.toLocaleString("en-IN")} sellable pcs`}
            icon={Boxes}
            tone="sky"
          />
        )}
      </div>

      {/* Main Tabbed Report Suite */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="overflow-x-auto pb-1">
          <TabsList className="inline-flex h-auto min-w-full flex-nowrap justify-start gap-1 bg-white p-1.5 sm:flex-wrap">
            {perms.profitAccess && (
              <TabsTrigger value="pnl">Profit & Loss</TabsTrigger>
            )}
            <TabsTrigger value="sales">Sales Trends</TabsTrigger>
            <TabsTrigger value="breakdown">Product / Size / Colour / Buyer</TabsTrigger>
            {perms.expensesAccess && (
              <TabsTrigger value="expenses">Expenses</TabsTrigger>
            )}
            <TabsTrigger value="inventory">Inventory Valuation</TabsTrigger>
            {data.productionCost.accessible && (
              <TabsTrigger value="production">Production Cost</TabsTrigger>
            )}
            {(perms.outstandingAccess || perms.suppliersAccess) && (
              <TabsTrigger value="balances">Receivables & Payables</TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* TAB 1: PROFIT & LOSS STATEMENT */}
        {perms.profitAccess && pnl && (
          <TabsContent value="pnl" className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <SectionCard
                className="lg:col-span-7"
                title="Profit & Loss Statement"
                description={`Strict accrual accounting for ${data.dateRange.label}`}
                icon={IndianRupee}
                action={
                  <Button asChild variant="outline" size="sm">
                    <a href={buildExportHref("pnl")}>
                      <Download className="h-3.5 w-3.5" />
                      P&L CSV
                    </a>
                  </Button>
                }
              >
                <div className="divide-y divide-[#E4ECF2] text-sm">
                  <PnlLine
                    label="Gross Sales Revenue (Excl. GST)"
                    note={`${pnl.invoiceCount} issued wholesale invoices (${pnl.totalPiecesSold} pcs)`}
                    amountPaise={pnl.grossSalesExclGstPaise}
                  />
                  <PnlLine
                    label="Less: Sales Discounts (Excl. GST)"
                    note="Item-level and bill-level discounts allowed"
                    amountPaise={-pnl.salesDiscountsExclGstPaise}
                    muted
                  />
                  <PnlLine
                    label="Less: Sales Returns (Excl. GST)"
                    note={`${pnl.returnCount} posted credit notes (${pnl.totalPiecesReturned} pcs)`}
                    amountPaise={-pnl.salesReturnsExclGstPaise}
                    muted
                  />
                  <PnlLine
                    label="Net Sales"
                    note="Sales Revenue − Sales Discounts − Sales Returns"
                    amountPaise={pnl.netSalesPaise}
                    highlight="sky"
                  />
                  <PnlLine
                    label="Cost of Goods Sold (Sold Shirts)"
                    note="Actual recorded FIFO/batch cost of invoiced garments"
                    amountPaise={pnl.cogsSoldPaise}
                  />
                  {pnl.restockedReturnedCogsPaise > 0 && (
                    <PnlLine
                      label="Less: Restocked Return COGS"
                      note="Good garments restored to sellable inventory"
                      amountPaise={-pnl.restockedReturnedCogsPaise}
                      muted
                    />
                  )}
                  <PnlLine
                    label="Net Cost of Goods Sold (COGS)"
                    note={
                      pnl.damagedReturnedCogsPaise > 0
                        ? `Includes ${formatPaiseINR(pnl.damagedReturnedCogsPaise)} damaged non-restockable returns`
                        : "Recorded cost of net shirts sold"
                    }
                    amountPaise={pnl.netCogsPaise}
                    highlight="neutral"
                  />
                  <PnlLine
                    label="Gross Profit"
                    note={`Net Sales − COGS (${pnl.grossMarginPct}% gross margin)`}
                    amountPaise={pnl.grossProfitPaise}
                    highlight={pnl.grossProfitPaise >= 0 ? "success" : "danger"}
                  />
                  <PnlLine
                    label="Less: Total Operating Expenses"
                    note={`${pnl.expenseVoucherCount} posted expense vouchers`}
                    amountPaise={-pnl.operatingExpensesPaise}
                    muted
                  />
                  <PnlLine
                    label="Net Profit"
                    note={`Gross Profit − Operating Expenses (${pnl.netMarginPct}% net margin)`}
                    amountPaise={pnl.netProfitPaise}
                    highlight={pnl.netProfitPaise >= 0 ? "success" : "danger"}
                  />
                </div>
              </SectionCard>

              <SectionCard
                className="lg:col-span-5"
                title="Accounting Rules Reconciliation"
                description="Balance-sheet & tax movements intentionally excluded from P&L"
                icon={ShieldCheck}
              >
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#243447]">
                        Fabric Purchases (Asset)
                      </span>
                      <span className="font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(
                          pnl.accountingReconciliation.fabricPurchasesTotalPaise
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-[#718096]">
                      {pnl.accountingReconciliation.fabricPurchasesCount} bills
                      increased Raw Material Stock — NOT expensed immediately.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#243447]">
                        Production Cost Capitalized
                      </span>
                      <span className="font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(
                          pnl.accountingReconciliation.productionCostCapitalizedPaise
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-[#718096]">
                      {pnl.accountingReconciliation.productionPiecesAccepted} good
                      shirts ({pnl.accountingReconciliation.productionReceiptsCount}{" "}
                      batches) capitalized to Finished Goods; enters P&L as COGS
                      only upon sale.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#243447]">
                        Supplier & Job-Worker Settlements
                      </span>
                      <span className="font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(
                          pnl.accountingReconciliation.supplierPaymentsOutflowPaise
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-[#718096]">
                      {pnl.accountingReconciliation.supplierPaymentsCount}{" "}
                      payments settled payable liability — NOT double-counted as OPEX.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#243447]">
                        Customer Collections Received
                      </span>
                      <span className="font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(
                          pnl.accountingReconciliation.customerCollectionsInflowPaise
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-[#718096]">
                      {pnl.accountingReconciliation.customerReceiptsCount} payment
                      receipts reduced Customer Receivable — NOT counted as extra
                      sales.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#69B6E6]/40 bg-[#EAF5FC]/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#1B679D]">
                        Net GST Collected (Tax Liability)
                      </span>
                      <span className="font-bold tabular-nums text-[#1B679D]">
                        {formatPaiseINR(pnl.netGstLiabilityPaise)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#4A5568]">
                      Excluded from Net Sales, Gross Profit, and Net Profit.
                    </p>
                  </div>
                </div>
              </SectionCard>
            </div>
          </TabsContent>
        )}

        {/* TAB 2: SALES TRENDS (DAILY / WEEKLY / MONTHLY / YEARLY) */}
        <TabsContent value="sales" className="space-y-5">
          <SectionCard
            title="Sales Trend Analysis"
            description="Switch between Daily, Weekly, Monthly, and Yearly sales aggregation"
            icon={BarChart3}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-0.5">
                  {GRANULARITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleGranularityChange(opt.value)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        granularity === opt.value
                          ? "bg-[#2787C9] text-white"
                          : "text-[#718096] hover:text-[#243447]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={buildExportHref("sales_trend")}>
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </a>
                </Button>
              </div>
            }
          >
            <div className="space-y-5">
              <SalesTrendBarChart
                points={salesTrendChartPoints}
                primaryLabel="Net Sales (Excl. GST)"
                secondaryLabel={perms.profitAccess ? "Gross Profit" : undefined}
              />

              {data.salesTrends.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2.5">Period</th>
                        <th className="px-3 py-2.5 text-right">Bills</th>
                        <th className="px-3 py-2.5 text-right">Net Pcs</th>
                        <th className="px-3 py-2.5 text-right">Gross (Excl GST)</th>
                        <th className="px-3 py-2.5 text-right">Disc / Ret</th>
                        <th className="px-3 py-2.5 text-right">Net Sales</th>
                        <th className="px-3 py-2.5 text-right">GST</th>
                        {perms.profitAccess && (
                          <>
                            <th className="px-3 py-2.5 text-right">COGS</th>
                            <th className="px-3 py-2.5 text-right">Gross Profit</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.salesTrends.map((row) => (
                        <tr key={row.bucketKey} className="hover:bg-[#F7FAFC]">
                          <td className="px-3 py-2.5 font-semibold text-[#243447]">
                            {row.label}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {row.invoiceCount}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {row.netPieces}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(row.grossSalesExclGstPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {formatPaiseINR(
                              row.discountsExclGstPaise + row.returnsExclGstPaise
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#243447]">
                            {formatPaiseINR(row.netSalesPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {formatPaiseINR(row.netGstPaise)}
                          </td>
                          {perms.profitAccess && (
                            <>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {formatPaiseINR(row.netCogsPaise ?? 0)}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                                  (row.grossProfitPaise ?? 0) >= 0
                                    ? "text-[#229B70]"
                                    : "text-[#D9534F]"
                                }`}
                              >
                                {formatPaiseINR(row.grossProfitPaise ?? 0)} (
                                {row.grossMarginPct ?? 0}%)
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </SectionCard>
        </TabsContent>

        {/* TAB 3: PRODUCT / SIZE / COLOUR / CUSTOMER SALES */}
        <TabsContent value="breakdown" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4ECF2] bg-white p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "product", label: "Product-wise", icon: Shirt },
                  { id: "size", label: "Size-wise", icon: Ruler },
                  { id: "color", label: "Colour-wise", icon: Palette },
                  { id: "customer", label: "Customer-wise", icon: Users },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBreakdownSubtab(item.id)}
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      breakdownSubtab === item.id
                        ? "bg-[#2787C9] text-white"
                        : "bg-[#F7FAFC] text-[#243447] hover:bg-[#EAF5FC]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <Button asChild variant="outline" size="sm">
              <a
                href={buildExportHref(
                  breakdownSubtab === "product"
                    ? "product_sales"
                    : breakdownSubtab === "size"
                      ? "size_sales"
                      : breakdownSubtab === "color"
                        ? "color_sales"
                        : "customer_sales"
                )}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </Button>
          </div>

          {breakdownSubtab === "product" && (
            <SectionCard
              title="Product-wise Sales Report"
              description="Net shirts sold, revenue contribution, and gross profit by shirt style"
              icon={Shirt}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <HorizontalDistributionChart
                    items={data.productSales.slice(0, 8).map((p) => ({
                      label: `${p.styleCode} — ${p.productName}`,
                      sublabel: `${p.netPieces} pcs`,
                      valuePaise: p.netSalesPaise,
                      rightText: `${formatPaiseINR(p.netSalesPaise)} (${p.sharePct}%)`,
                    }))}
                  />
                </div>
                <div className="overflow-x-auto lg:col-span-7">
                  <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Sold</th>
                        <th className="px-3 py-2 text-right">Net Pcs</th>
                        <th className="px-3 py-2 text-right">Net Sales</th>
                        {perms.profitAccess && (
                          <th className="px-3 py-2 text-right">Gross Profit</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.productSales.map((p) => (
                        <tr key={p.productStyleId}>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#243447]">
                              {p.productName}
                            </p>
                            <p className="font-mono text-[11px] text-[#718096]">
                              {p.styleCode}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {p.piecesSold}
                            {p.piecesReturned > 0 && (
                              <span className="text-[#D9534F]">
                                {" "}
                                (-{p.piecesReturned})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {p.netPieces}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                            {formatPaiseINR(p.netSalesPaise)}
                          </td>
                          {perms.profitAccess && (
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#229B70]">
                              {formatPaiseINR(p.grossProfitPaise ?? 0)} (
                              {p.grossMarginPct ?? 0}%)
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          )}

          {breakdownSubtab === "size" && (
            <SectionCard
              title="Size-wise Sales Report"
              description="Combines size-set variant breakdowns and loose shirt sales ordered by configured size settings"
              icon={Ruler}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <HorizontalDistributionChart
                    items={data.sizeSales.map((s) => ({
                      label: `Size ${s.size}`,
                      sublabel: `${s.netPieces} net pcs`,
                      valuePaise: s.netSalesPaise,
                      rightText: `${formatPaiseINR(s.netSalesPaise)} (${s.sharePct}%)`,
                      colorHex: "#69B6E6",
                    }))}
                  />
                </div>
                <div className="overflow-x-auto lg:col-span-7">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Size</th>
                        <th className="px-3 py-2 text-right">Sold</th>
                        <th className="px-3 py-2 text-right">Returned</th>
                        <th className="px-3 py-2 text-right">Net Pcs</th>
                        <th className="px-3 py-2 text-right">Avg Rate</th>
                        <th className="px-3 py-2 text-right">Net Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.sizeSales.map((s) => (
                        <tr key={s.size}>
                          <td className="px-3 py-2.5">
                            <Badge variant="default">{s.size}</Badge>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {s.piecesSold}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {s.piecesReturned}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {s.netPieces}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {formatPaiseINR(s.avgRatePerPiecePaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#243447]">
                            {formatPaiseINR(s.netSalesPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          )}

          {breakdownSubtab === "color" && (
            <SectionCard
              title="Colour-wise Sales Report"
              description="Demand & margin breakdown by shirt colour"
              icon={Palette}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <HorizontalDistributionChart
                    items={data.colorSales.map((c) => ({
                      label: c.color,
                      sublabel: `${c.netPieces} pcs`,
                      valuePaise: c.netSalesPaise,
                      rightText: `${formatPaiseINR(c.netSalesPaise)} (${c.sharePct}%)`,
                      colorHex: "#229B70",
                    }))}
                  />
                </div>
                <div className="overflow-x-auto lg:col-span-7">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Colour</th>
                        <th className="px-3 py-2 text-right">Net Pcs</th>
                        <th className="px-3 py-2 text-right">Share</th>
                        <th className="px-3 py-2 text-right">Net Sales</th>
                        {perms.profitAccess && (
                          <th className="px-3 py-2 text-right">Gross Profit</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.colorSales.map((c) => (
                        <tr key={c.color}>
                          <td className="px-3 py-2.5 font-semibold text-[#243447]">
                            {c.color}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {c.netPieces}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {c.sharePct}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                            {formatPaiseINR(c.netSalesPaise)}
                          </td>
                          {perms.profitAccess && (
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#229B70]">
                              {formatPaiseINR(c.grossProfitPaise ?? 0)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          )}

          {breakdownSubtab === "customer" && (
            <SectionCard
              title="Customer-wise Sales Report"
              description="Wholesale revenue and live outstanding per retail shop"
              icon={Users}
            >
              {data.customerSales.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#718096]">
                  No customer sales recorded for this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Retail Shop</th>
                        <th className="px-3 py-2">Village / City</th>
                        <th className="px-3 py-2 text-right">Bills</th>
                        <th className="px-3 py-2 text-right">Net Pcs</th>
                        <th className="px-3 py-2 text-right">Net Sales (Excl GST)</th>
                        <th className="px-3 py-2 text-right">Gross Billed</th>
                        <th className="px-3 py-2 text-right">Live Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.customerSales.map((c) => (
                        <tr key={c.customerId} className="hover:bg-[#F7FAFC]">
                          <td className="px-3 py-2.5 font-semibold text-[#1B679D]">
                            <Link
                              href={`/customers/${c.customerId}`}
                              className="hover:underline"
                            >
                              {c.shopName}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-[#718096]">
                            {c.village || c.city || "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {c.invoiceCount}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {c.netPieces}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#243447]">
                            {formatPaiseINR(c.netSalesPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {formatPaiseINR(c.grossBilledInclGstPaise)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                              c.currentOutstandingPaise > 0
                                ? "text-[#D99B32]"
                                : "text-[#229B70]"
                            }`}
                          >
                            {formatPaiseINR(c.currentOutstandingPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}
        </TabsContent>

        {/* TAB 4: EXPENSE REPORT */}
        {perms.expensesAccess && (
          <TabsContent value="expenses" className="space-y-4">
            <SectionCard
              title="Operating Expense Report"
              description={`Category-wise summary for ${data.dateRange.label}`}
              icon={Wallet}
              action={
                <Button asChild variant="outline" size="sm">
                  <a href={buildExportHref("expenses")}>
                    <Download className="h-3.5 w-3.5" />
                    Expense Summary CSV
                  </a>
                </Button>
              }
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <HorizontalDistributionChart
                    items={data.expenseBreakdown
                      .filter((e) => e.amountPaise > 0)
                      .sort((a, b) => b.amountPaise - a.amountPaise)
                      .map((e) => ({
                        label: e.label,
                        sublabel: `${e.voucherCount} vouchers`,
                        valuePaise: e.amountPaise,
                        rightText: `${formatPaiseINR(e.amountPaise)} (${e.sharePct}%)`,
                        colorHex: "#D99B32",
                      }))}
                    emptyText="No posted operating expenses in this period."
                  />
                </div>
                <div className="overflow-x-auto lg:col-span-7">
                  <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Expense Head</th>
                        <th className="px-3 py-2 text-right">Vouchers</th>
                        <th className="px-3 py-2 text-right">Base OPEX</th>
                        <th className="px-3 py-2 text-right">Input GST</th>
                        <th className="px-3 py-2 text-right">Total Paid</th>
                        <th className="px-3 py-2 text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.expenseBreakdown.map((e) => (
                        <tr key={e.category}>
                          <td className="px-3 py-2.5 font-semibold text-[#243447]">
                            {e.label}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {e.voucherCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                            {formatPaiseINR(e.amountPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {formatPaiseINR(e.gstAmountPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(e.totalAmountPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {e.sharePct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          </TabsContent>
        )}

        {/* TAB 5: INVENTORY VALUATION */}
        <TabsContent value="inventory" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Sellable Finished Shirts"
              value={`${data.inventoryValuation.summary.totalSellablePieces.toLocaleString("en-IN")} pcs`}
              subtitle={`Defective isolated: ${data.inventoryValuation.summary.totalDefectivePieces} pcs`}
              icon={Boxes}
              tone="sky"
            />
            <StatCard
              title="Wholesale Stock Value"
              value={formatPaiseINR(
                data.inventoryValuation.summary.finishedWholesaleValuePaise
              )}
              subtitle="Current sellable shirts at wholesale price"
              icon={IndianRupee}
              tone="success"
            />
            {perms.costAccess && (
              <>
                <StatCard
                  title="Finished Goods Cost Value"
                  value={formatPaiseINR(
                    data.inventoryValuation.summary
                      .finishedSellableCostValuePaise ?? 0
                  )}
                  subtitle={`Defective cost: ${formatPaiseINR(
                    data.inventoryValuation.summary
                      .finishedDefectiveCostValuePaise ?? 0
                  )}`}
                  icon={Wallet}
                  tone="neutral"
                />
                <StatCard
                  title="Total Inventory Cost"
                  value={formatPaiseINR(
                    data.inventoryValuation.summary.totalInventoryCostValuePaise ??
                      0
                  )}
                  subtitle={`Includes Raw Materials ${formatPaiseINR(
                    data.inventoryValuation.summary.rawMaterialCostValuePaise ??
                      0
                  )}`}
                  icon={CheckCircle2}
                  tone="sky"
                />
              </>
            )}
          </div>

          <SectionCard
            title="Finished Goods Stock Valuation"
            description="Variant-level quantities, defective stock separation, and valuation"
            icon={Boxes}
            action={
              <Button asChild variant="outline" size="sm">
                <a href={buildExportHref("inventory_valuation")}>
                  <Download className="h-3.5 w-3.5" />
                  Inventory CSV
                </a>
              </Button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                    <th className="px-3 py-2">SKU</th>
                    <th className="px-3 py-2">Style & Colour</th>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2 text-right">Sellable</th>
                    <th className="px-3 py-2 text-right">Defective</th>
                    {perms.costAccess && (
                      <>
                        <th className="px-3 py-2 text-right">Unit Cost</th>
                        <th className="px-3 py-2 text-right">Cost Value</th>
                      </>
                    )}
                    <th className="px-3 py-2 text-right">Wholesale Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF2]">
                  {data.inventoryValuation.finishedVariants.map((v) => (
                    <tr key={v.sku} className="hover:bg-[#F7FAFC]">
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-[#1B679D]">
                        {v.sku}
                      </td>
                      <td className="px-3 py-2">
                        {v.styleCode} — {v.productName} ({v.color})
                      </td>
                      <td className="px-3 py-2">{v.size}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {v.sellableStock}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#D99B32]">
                        {v.defectiveStock}
                      </td>
                      {perms.costAccess && (
                        <>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatPaiseINR(v.costPricePaise ?? 0)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {formatPaiseINR(v.sellableCostValuePaise ?? 0)}
                          </td>
                        </>
                      )}
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(v.wholesaleValuePaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {data.inventoryValuation.rawMaterials.length > 0 && (
            <SectionCard
              title="Raw Material Inventory Valuation"
              description="Available fabric & trims capitalized at weighted average cost"
              icon={Boxes}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Material & Colour</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                      {perms.costAccess && (
                        <>
                          <th className="px-3 py-2 text-right">Avg Cost / Unit</th>
                          <th className="px-3 py-2 text-right">Stock Value</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4ECF2]">
                    {data.inventoryValuation.rawMaterials.map((rm) => (
                      <tr key={rm.rawMaterialId}>
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-[#1B679D]">
                          {rm.code}
                        </td>
                        <td className="px-3 py-2">
                          {rm.name}
                          {rm.color ? ` (${rm.color})` : ""}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {rm.currentStock} {rm.unit}
                        </td>
                        {perms.costAccess && (
                          <>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatPaiseINR(rm.avgCostPerUnitPaise ?? 0)}
                            </td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums">
                              {formatPaiseINR(rm.stockValuePaise ?? 0)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </TabsContent>

        {/* TAB 6: PRODUCTION COST REPORT */}
        {data.productionCost.accessible && (
          <TabsContent value="production" className="space-y-4">
            {data.productionCost.summary && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  title="Production Batches"
                  value={data.productionCost.summary.batchCount}
                  subtitle={`${data.productionCost.summary.totalAcceptedPieces} good pcs • ${data.productionCost.summary.totalRejectedPieces} rejected`}
                  icon={Factory}
                  tone="sky"
                />
                <StatCard
                  title="Fabric Consumed"
                  value={formatPaiseINR(
                    data.productionCost.summary.totalFabricCostPaise
                  )}
                  subtitle="Capitalized from raw material issues"
                  icon={Boxes}
                  tone="neutral"
                />
                <StatCard
                  title="Stitching & Overheads"
                  value={formatPaiseINR(
                    data.productionCost.summary.totalStitchingCostPaise +
                      data.productionCost.summary.totalOverheadsCostPaise
                  )}
                  subtitle={`Stitching ${formatPaiseINR(data.productionCost.summary.totalStitchingCostPaise)}`}
                  icon={Wallet}
                  tone="warning"
                />
                <StatCard
                  title="Weighted Avg Cost / Shirt"
                  value={formatPaiseINR(
                    data.productionCost.summary.weightedAvgCostPerShirtPaise
                  )}
                  subtitle={`Total capitalized ${formatPaiseINR(
                    data.productionCost.summary.totalBatchCostPaise
                  )}`}
                  icon={CheckCircle2}
                  tone="success"
                />
              </div>
            )}

            <SectionCard
              title="Batch Production Cost Report"
              description="Manufacturing cost breakdown capitalized into Finished Goods inventory"
              icon={Factory}
              action={
                <Button asChild variant="outline" size="sm">
                  <a href={buildExportHref("production_cost")}>
                    <Download className="h-3.5 w-3.5" />
                    Production Cost CSV
                  </a>
                </Button>
              }
            >
              {data.productionCost.rows.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#718096]">
                  No posted production receipts in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Receipt / Challan</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Job Worker & Style</th>
                        <th className="px-3 py-2 text-right">Accepted</th>
                        <th className="px-3 py-2 text-right">Fabric Cost</th>
                        <th className="px-3 py-2 text-right">Stitching</th>
                        <th className="px-3 py-2 text-right">Batch Total</th>
                        <th className="px-3 py-2 text-right">Cost / Shirt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.productionCost.rows.map((r) => (
                        <tr key={r.receiptId}>
                          <td className="px-3 py-2.5">
                            <p className="font-mono text-xs font-bold text-[#1B679D]">
                              {r.receiptNumber}
                            </p>
                            <p className="font-mono text-[11px] text-[#718096]">
                              {r.challanNumber}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {formatDate(r.receiptDate)}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-[#243447]">
                              {r.productName} ({r.styleCode})
                            </p>
                            <p className="text-xs text-[#718096]">
                              {r.jobWorkerName}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {r.acceptedPieces}
                            {r.rejectedPieces > 0 && (
                              <span className="text-[#D9534F]">
                                {" "}
                                ({r.rejectedPieces} rej)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(r.fabricConsumedCostPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(r.stitchingChargePaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                            {formatPaiseINR(r.totalBatchCostPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#229B70]">
                            {formatPaiseINR(r.costPerShirtPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </TabsContent>
        )}

        {/* TAB 7: CUSTOMER RECEIVABLES & SUPPLIER PAYABLES */}
        {(perms.outstandingAccess || perms.suppliersAccess) && (
          <TabsContent value="balances" className="space-y-5">
            {perms.outstandingAccess && (
              <SectionCard
                title="Customer Receivable & Aging Report"
                description={`Total Receivable: ${formatPaiseINR(
                  data.customerReceivables.totalReceivablePaise
                )} • Overdue: ${formatPaiseINR(
                  data.customerReceivables.totalOverduePaise
                )}`}
                icon={Users}
                action={
                  <Button asChild variant="outline" size="sm">
                    <a href={buildExportHref("customer_receivables")}>
                      <Download className="h-3.5 w-3.5" />
                      Receivables CSV
                    </a>
                  </Button>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Retail Shop</th>
                        <th className="px-3 py-2">Village / Mobile</th>
                        <th className="px-3 py-2 text-right">Invoiced</th>
                        <th className="px-3 py-2 text-right">Paid + Ret</th>
                        <th className="px-3 py-2 text-right">0–15d</th>
                        <th className="px-3 py-2 text-right">16–30d</th>
                        <th className="px-3 py-2 text-right">31+d</th>
                        <th className="px-3 py-2 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.customerReceivables.rows.map((c) => (
                        <tr key={c.customerId}>
                          <td className="px-3 py-2.5 font-semibold text-[#1B679D]">
                            <Link
                              href={`/customers/${c.customerId}`}
                              className="hover:underline"
                            >
                              {c.shopName}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-[#718096]">
                            {c.village || "—"} • {c.phone}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(c.totalInvoicedPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#229B70]">
                            {formatPaiseINR(
                              c.totalPaidPaise + c.totalReturnedPaise
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(c.bucket0To15Paise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(c.bucket16To30Paise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#D9534F]">
                            {formatPaiseINR(
                              c.bucket31To60Paise + c.bucketOver60Paise
                            )}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                              c.outstandingBalancePaise > 0
                                ? "text-[#D99B32]"
                                : "text-[#229B70]"
                            }`}
                          >
                            {formatPaiseINR(c.outstandingBalancePaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            )}

            {perms.suppliersAccess && (
              <SectionCard
                title="Supplier & Job-Worker Payable Report"
                description={`Total Outstanding Payable: ${formatPaiseINR(
                  data.supplierPayables.totalPayablePaise
                )}`}
                icon={Truck}
                action={
                  <Button asChild variant="outline" size="sm">
                    <a href={buildExportHref("supplier_payables")}>
                      <Download className="h-3.5 w-3.5" />
                      Payables CSV
                    </a>
                  </Button>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[660px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase text-[#718096]">
                        <th className="px-3 py-2">Party Name</th>
                        <th className="px-3 py-2">Type & City</th>
                        <th className="px-3 py-2 text-right">Opening</th>
                        <th className="px-3 py-2 text-right">Total Billed</th>
                        <th className="px-3 py-2 text-right">Total Paid</th>
                        <th className="px-3 py-2 text-right">Payable Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {data.supplierPayables.rows.map((s) => (
                        <tr key={s.supplierId}>
                          <td className="px-3 py-2.5 font-semibold text-[#1B679D]">
                            <Link
                              href={`/suppliers/${s.supplierId}`}
                              className="hover:underline"
                            >
                              {s.name}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-[#718096]">
                            {s.partyType.replaceAll("_", " ")}
                            {s.city ? ` • ${s.city}` : ""}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(s.openingBalancePaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatPaiseINR(s.totalBilledPaise)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#229B70]">
                            {formatPaiseINR(s.totalPaidPaise)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                              s.outstandingPayablePaise > 0
                                ? "text-[#D99B32]"
                                : "text-[#229B70]"
                            }`}
                          >
                            {formatPaiseINR(s.outstandingPayablePaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function PnlLine({
  label,
  note,
  amountPaise,
  highlight,
  muted,
}: {
  label: string;
  note: string;
  amountPaise: number;
  highlight?: "sky" | "success" | "danger" | "neutral";
  muted?: boolean;
}) {
  const rowBg =
    highlight === "sky"
      ? "bg-[#EAF5FC]/70 px-3 rounded-lg"
      : highlight === "success"
        ? "bg-[#ECF8F3] px-3 rounded-lg"
        : highlight === "danger"
          ? "bg-[#FDEEEE] px-3 rounded-lg"
          : highlight === "neutral"
            ? "bg-[#F7FAFC] px-3 rounded-lg"
            : "px-1";

  const amountColor =
    highlight === "success"
      ? "text-[#229B70] font-bold"
      : highlight === "danger"
        ? "text-[#D9534F] font-bold"
        : highlight === "sky"
          ? "text-[#1B679D] font-bold"
          : muted
            ? "text-[#718096]"
            : "text-[#243447] font-semibold";

  return (
    <div className={`flex items-center justify-between gap-4 py-3 ${rowBg}`}>
      <div className="min-w-0">
        <p
          className={
            highlight
              ? "font-bold text-[#243447]"
              : muted
                ? "text-[#4A5568]"
                : "font-medium text-[#243447]"
          }
        >
          {label}
        </p>
        <p className="text-xs text-[#718096]">{note}</p>
      </div>
      <span className={`shrink-0 tabular-nums ${amountColor}`}>
        {amountPaise < 0 ? `−${formatPaiseINR(Math.abs(amountPaise))}` : formatPaiseINR(amountPaise)}
      </span>
    </div>
  );
}
