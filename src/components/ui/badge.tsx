import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default: "border-[#69B6E6]/50 bg-[#EAF5FC] text-[#1B679D]",
        secondary: "border-[#E4ECF2] bg-[#F7FAFC] text-[#556477]",
        success: "border-[#229B70]/30 bg-[#ECF8F3] text-[#166E4F]",
        warning: "border-[#D99B32]/40 bg-[#FDF6E8] text-[#8C6014]",
        danger: "border-[#D9534F]/35 bg-[#FDEEEE] text-[#A93532]",
        outline: "border-[#E4ECF2] bg-white text-[#243447]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
