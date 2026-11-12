import React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  className?: string;
}

export function BrandLogo({
  subtitle = "Wholesale & Garment ERP",
  size = "md",
  showText = true,
  className,
}: BrandLogoProps) {
  const markSize =
    size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
        ? "h-12 w-12 rounded-xl"
        : "h-9 w-9 rounded-lg";

  const svgSize =
    size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <div
        className={cn(
          "flex shrink-0 items-center justify-center bg-[#2787C9] text-white shadow-[0_1px_3px_rgba(39,135,201,0.28)]",
          markSize
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={svgSize}
        >
          <path
            d="M8.2 4.5L12 6.8L15.8 4.5L20 7.2L18.4 11.4L16.4 10.6V19.5H7.6V10.6L5.6 11.4L4 7.2L8.2 4.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M12 6.8V19.5"
            stroke="#EAF5FC"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {showText && (
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-[#243447]">
            VastraFlow <span className="text-[#2787C9]">ERP</span>
          </p>
          {subtitle && (
            <p className="truncate text-xs font-medium text-[#718096]">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
