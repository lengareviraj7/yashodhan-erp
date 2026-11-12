"use client";

import React from "react";
import { formatPaiseINR } from "@/lib/format";

export interface TrendChartPoint {
  label: string;
  primaryPaise: number;
  secondaryPaise?: number;
}

function formatCompactINR(paise: number): string {
  const rupees = Math.round(paise / 100);
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${abs}`;
}

export function SalesTrendBarChart({
  points,
  primaryLabel = "Net Sales",
  secondaryLabel,
}: {
  points: TrendChartPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
}) {
  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] px-4 py-10 text-center text-xs text-[#718096]">
        No transactions in this date range to plot.
      </div>
    );
  }

  const displayPoints = points.slice(-14);
  const maxVal = Math.max(
    100,
    ...displayPoints.map((p) =>
      Math.max(Math.abs(p.primaryPaise), Math.abs(p.secondaryPaise ?? 0))
    )
  );
  const hasSecondary = Boolean(
    secondaryLabel && displayPoints.some((p) => p.secondaryPaise !== undefined)
  );

  const svgWidth = 720;
  const svgHeight = 230;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 42;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const slotW = plotW / displayPoints.length;

  return (
    <div className="space-y-3">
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
        {points.length > 14 && (
          <span className="text-[11px] text-[#718096]">
            Showing latest 14 periods
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-56 w-full min-w-[440px]"
          role="img"
          aria-label="Sales trend bar chart"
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
                  x={padLeft - 8}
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

          {displayPoints.map((pt, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const barW = hasSecondary
              ? Math.min(20, Math.max(8, slotW * 0.3))
              : Math.min(34, Math.max(12, slotW * 0.46));

            const pRatio = Math.max(0, pt.primaryPaise) / maxVal;
            const pHeight = Math.max(pt.primaryPaise > 0 ? 3 : 0, pRatio * plotH);
            const pX = hasSecondary ? centerX - barW - 2 : centerX - barW / 2;
            const pY = padTop + plotH - pHeight;

            const sVal = pt.secondaryPaise ?? 0;
            const sRatio = Math.max(0, sVal) / maxVal;
            const sHeight = Math.max(sVal > 0 ? 3 : 0, sRatio * plotH);
            const sX = centerX + 2;
            const sY = padTop + plotH - sHeight;

            const shortLabel =
              pt.label.length > 11 ? `${pt.label.slice(0, 10)}…` : pt.label;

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
                  <title>{`${pt.label} — ${primaryLabel}: ${formatPaiseINR(pt.primaryPaise)}`}</title>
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
                    <title>{`${pt.label} — ${secondaryLabel}: ${formatPaiseINR(sVal)}`}</title>
                  </rect>
                )}

                <text
                  x={centerX}
                  y={svgHeight - 16}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#718096"
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export interface HorizontalBarItem {
  label: string;
  sublabel?: string;
  valuePaise: number;
  rightText: string;
  colorHex?: string;
}

export function HorizontalDistributionChart({
  items,
  emptyText = "No records for this period.",
}: {
  items: HorizontalBarItem[];
  emptyText?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] px-4 py-8 text-center text-xs text-[#718096]">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((i) => Math.max(0, i.valuePaise)));

  return (
    <div className="space-y-2.5">
      {items.map((item, idx) => {
        const pct = Math.max(
          item.valuePaise > 0 ? 2 : 0,
          Math.min(100, (Math.max(0, item.valuePaise) / maxVal) * 100)
        );
        return (
          <div key={`${item.label}-${idx}`} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <div className="min-w-0 truncate">
                <span className="font-semibold text-[#243447]">{item.label}</span>
                {item.sublabel && (
                  <span className="ml-1.5 text-[#718096]">{item.sublabel}</span>
                )}
              </div>
              <span className="shrink-0 font-semibold tabular-nums text-[#243447]">
                {item.rightText}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAF5FC]">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${pct}%`,
                  backgroundColor: item.colorHex || "#2787C9",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
