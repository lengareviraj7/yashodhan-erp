import React from "react";
import { Card, CardContent } from "@/components/ui/card";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center px-5 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#69B6E6]/35 bg-[#EAF5FC] text-[#2787C9]">
          {icon}
        </div>
        <h3 className="text-sm font-semibold text-[#243447]">{title}</h3>
        {description && (
          <p className="mt-1 max-w-md text-xs sm:text-sm text-[#718096]">
            {description}
          </p>
        )}
        {action && <div className="mt-4">{action}</div>}
      </CardContent>
    </Card>
  );
}
