import React from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type StatTone = "sky" | "success" | "warning" | "danger" | "neutral";

const TONE_ICON_STYLES: Record<StatTone, string> = {
  sky: "bg-[#EAF5FC] text-[#2787C9] border-[#69B6E6]/35",
  success: "bg-[#ECF8F3] text-[#229B70] border-[#229B70]/25",
  warning: "bg-[#FDF6E8] text-[#D99B32] border-[#D99B32]/30",
  danger: "bg-[#FDEEEE] text-[#D9534F] border-[#D9534F]/25",
  neutral: "bg-[#F7FAFC] text-[#556477] border-[#E4ECF2]",
};

interface StatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  className?: string;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "sky",
  className,
}: StatCardProps) {
  return (
    <Card className={cn("h-full", className)}>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              {title}
            </p>
            <div className="mt-2 text-xl sm:text-2xl font-bold tabular-nums tracking-tight text-[#243447]">
              {value}
            </div>
          </div>
          {Icon && (
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                TONE_ICON_STYLES[tone]
              )}
            >
              <Icon className="h-5 w-5" />
            </div>
          )}
        </div>
        {subtitle && (
          <div className="mt-2.5 text-xs text-[#718096]">{subtitle}</div>
        )}
      </CardContent>
    </Card>
  );
}
