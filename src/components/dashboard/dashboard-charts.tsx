"use client";

import React from "react";
import {
  BarChart3,
  IndianRupee,
  PieChart,
  Ruler,
  Shirt,
  TrendingUp,
} from "lucide-react";
import { formatNumber, formatPaiseINR } from "@/lib/format";
import { SectionCard } from "@/components/shared/section-card";
import { HorizontalDistributionChart } from "@/components/reports/report-charts";
import type {
  DailySalesPointDTO,
  DashboardExpenseSliceDTO,
  DashboardProductSalesItemDTO,
  DashboardSizeSalesItemDTO,
  MonthlySalesPointDTO,
} from "@/services/dashboard.service";

function formatCompactINR(paise: number): string {
  const rupees = Math.round(paise / 100);
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${abs}`;
}

function CompactBarSvg({
  items,
  primaryLabel,
  secondaryLabel,
  emptyText,
}: {
  items: Array<{
    label: string;
    primaryPaise: number;
    secondaryPaise?: number;
    tooltip: string;
  }>;
  primaryLabel: string;
  secondaryLabel?: string;
  emptyText: string;
}) {
  const hasAnyValue = items.some(
    (i) => i.primaryPaise !== 0 || (i.secondaryPaise ?? 0) !== 0
  );

  if (items.length === 0 || !hasAnyValue) {
    return (
      <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] px-4 py-10 text-center text-xs text-[#718096]">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(
    100,
    ...items.map((p) =>
      Math.max(Math.abs(p.primaryPaise), Math.abs(p.secondaryPaise ?? 0))
    )
  );
  const hasSecondary = Boolean(
    secondaryLabel && items.some((p) => p.secondaryPaise !== undefined)
  );

  const svgWidth = 540;
  const svgHeight = 205;
  const padLeft = 52;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const slotW = plotW / items.length;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-4 text-xs text-[#718096]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#243447]">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#2787C9]" />
          {primaryLabel}
        </span>
        {hasSecondary && secondaryLabel && (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#243447]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#229B70]" />
            {secondaryLabel}
          </span>
        )}
      </div>

      <div className="w-full">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-48 w-full"
          role="img"
          aria-label={primaryLabel}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + plotH * (1 - frac);
            const val = Math.round(maxVal * frac);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="#E4ECF2"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="#718096"
                >
                  {formatCompactINR(val)}
                </text>
              </g>
            );
          })}

          {items.map((pt, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const barW = hasSecondary
              ? Math.min(18, Math.max(9, slotW * 0.28))
              : Math.min(30, Math.max(14, slotW * 0.44));

            const pVal = Math.max(0, pt.primaryPaise);
            const pHeight = pVal > 0 ? Math.max(3, (pVal / maxVal) * plotH) : 0;
            const pX = hasSecondary ? centerX - barW - 2 : centerX - barW / 2;
            const pY = padTop + plotH - pHeight;

            const sVal = pt.secondaryPaise ?? 0;
            const sHeight =
              Math.abs(sVal) > 0
                ? Math.max(3, (Math.abs(sVal) / maxVal) * plotH)
                : 0;
            const sX = centerX + 2;
            const sY = padTop + plotH - sHeight;

            return (
              <g key={`${pt.label}-${idx}`}>
                <rect
                  x={pX}
                  y={pY}
                  width={barW}
                  height={pHeight}
                  rx={3}
                  fill="#2787C9"
                >
                  <title>{pt.tooltip}</title>
                </rect>

                {hasSecondary && (
                  <rect
                    x={sX}
                    y={sY}
                    width={barW}
                    height={sHeight}
                    rx={3}
                    fill={sVal >= 0 ? "#229B70" : "#D9534F"}
                  >
                    <title>{pt.tooltip}</title>
                  </rect>
                )}

                <text
                  x={centerX}
                  y={svgHeight - 12}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#718096"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

const EXPENSE_PALETTE = [
  "#2787C9",
  "#229B70",
  "#D99B32",
  "#69B6E6",
  "#1B679D",
  "#D9534F",
  "#718096",
];

export interface DashboardChartsProps {
  periodLabel: string;
  canViewSales: boolean;
  canViewProfit: boolean;
  canViewExpenses: boolean;
  dailySalesLast7Days: DailySalesPointDTO[];
  monthlySalesLast6Months: MonthlySalesPointDTO[];
  productWiseSales: DashboardProductSalesItemDTO[];
  topSellingDesigns: DashboardProductSalesItemDTO[];
  sizeWiseSales: DashboardSizeSalesItemDTO[];
  expenseDistribution: DashboardExpenseSliceDTO[];
}

export function DashboardCharts({
  periodLabel,
  canViewSales,
  canViewProfit,
  canViewExpenses,
  dailySalesLast7Days,
  monthlySalesLast6Months,
  productWiseSales,
  topSellingDesigns,
  sizeWiseSales,
  expenseDistribution,
}: DashboardChartsProps) {
  if (!canViewSales && !canViewExpenses) {
    return null;
  }

  return (
    <section className="space-y-3" aria-label="Business Overview Charts">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#243447]">
            Business Overview
          </h2>
          <p className="text-xs text-[#718096]">
            Live revenue, product mix, size demand &amp; operating expenses
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {canViewSales && (
          <SectionCard
            title="Daily Sales — Last 7 Days"
            description="Net invoiced sales (excl. GST) over the past 7 days"
            icon={TrendingUp}
          >
            <CompactBarSvg
              items={dailySalesLast7Days.map((d) => ({
                label: d.label,
                primaryPaise: d.netSalesPaise,
                tooltip: `${d.label}: ${formatPaiseINR(d.netSalesPaise)} (${d.invoiceCount} invoices, ${d.piecesSold} pcs)`,
              }))}
              primaryLabel="Daily Net Sales"
              emptyText="No invoices recorded during the last 7 days."
            />
          </SectionCard>
        )}

        {canViewSales && (
          <SectionCard
            title="Monthly Sales (6-Month Trend)"
            description={
              canViewProfit
                ? "Monthly net sales vs gross profit (last 6 months)"
                : "Monthly wholesale sales volume (last 6 months)"
            }
            icon={BarChart3}
          >
            <CompactBarSvg
              items={monthlySalesLast6Months.map((m) => ({
                label: m.label,
                primaryPaise: m.netSalesPaise,
                ...(canViewProfit && m.grossProfitPaise !== undefined
                  ? { secondaryPaise: m.grossProfitPaise }
                  : {}),
                tooltip: `${m.label}: Sales ${formatPaiseINR(m.netSalesPaise)}${
                  canViewProfit && m.grossProfitPaise !== undefined
                    ? ` | GP ${formatPaiseINR(m.grossProfitPaise)}`
                    : ""
                } (${m.invoiceCount} inv)`,
              }))}
              primaryLabel="Monthly Net Sales"
              secondaryLabel={canViewProfit ? "Gross Profit" : undefined}
              emptyText="No monthly sales recorded in the last 6 months."
            />
          </SectionCard>
        )}

        {canViewSales && (
          <SectionCard
            title="Product-Wise Sales"
            description={`Revenue contribution by shirt style • ${periodLabel}`}
            icon={IndianRupee}
          >
            <HorizontalDistributionChart
              items={productWiseSales.slice(0, 6).map((p, idx) => ({
                label: `${p.styleCode} • ${p.productName}`,
                sublabel: `${formatNumber(p.netPieces)} pcs (${p.sharePct}%)`,
                valuePaise: Math.max(0, p.netSalesPaise),
                rightText: formatPaiseINR(p.netSalesPaise, false),
                colorHex: idx === 0 ? "#2787C9" : "#69B6E6",
              }))}
              emptyText={`No product sales recorded for ${periodLabel}.`}
            />
          </SectionCard>
        )}

        {canViewSales && (
          <SectionCard
            title="Top-Selling Shirt Designs"
            description={`Ranked by net shirt pieces sold • ${periodLabel}`}
            icon={Shirt}
          >
            <HorizontalDistributionChart
              items={topSellingDesigns.slice(0, 6).map((p, idx) => ({
                label: `#${idx + 1} ${p.productName}`,
                sublabel: `${p.styleCode} • ${formatNumber(p.setPieces)} set / ${formatNumber(p.loosePieces)} loose pcs`,
                valuePaise: Math.max(0, p.netPieces),
                rightText: `${formatNumber(p.netPieces)} pcs`,
                colorHex: idx === 0 ? "#229B70" : "#2787C9",
              }))}
              emptyText={`No top-selling shirt designs recorded for ${periodLabel}.`}
            />
          </SectionCard>
        )}

        {canViewSales && (
          <SectionCard
            title="Size-Wise Sales Distribution"
            description={`Demand across shirt sizes • ${periodLabel}`}
            icon={Ruler}
          >
            <HorizontalDistributionChart
              items={sizeWiseSales.map((s) => ({
                label: `Size ${s.size}`,
                sublabel: `${s.sharePct}% share • ${formatPaiseINR(s.netSalesPaise, false)}`,
                valuePaise: Math.max(0, s.netPieces),
                rightText: `${formatNumber(s.netPieces)} pcs`,
                colorHex: "#2787C9",
              }))}
              emptyText={`No size-wise sales data for ${periodLabel}.`}
            />
          </SectionCard>
        )}

        {canViewExpenses && (
          <SectionCard
            title="Expense Distribution"
            description={`Operating expenses by category • ${periodLabel}`}
            icon={PieChart}
          >
            <HorizontalDistributionChart
              items={expenseDistribution.map((e, idx) => ({
                label: e.label,
                sublabel: `${e.voucherCount} voucher${e.voucherCount === 1 ? "" : "s"} (${e.sharePct}%)`,
                valuePaise: e.amountPaise,
                rightText: formatPaiseINR(e.amountPaise, false),
                colorHex: EXPENSE_PALETTE[idx % EXPENSE_PALETTE.length],
              }))}
              emptyText={`No operating expenses posted for ${periodLabel}.`}
            />
          </SectionCard>
        )}
      </div>
    </section>
  );
}
