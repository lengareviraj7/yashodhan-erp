import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2787C9]/40 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-[#2787C9] text-white shadow-[0_1px_2px_rgba(36,52,71,0.08)] hover:bg-[#1F72AC] active:bg-[#1A5E8F]",
        secondary:
          "bg-[#EAF5FC] text-[#1B679D] border border-[#69B6E6]/45 hover:bg-[#DCEEF9]",
        outline:
          "border border-[#E4ECF2] bg-white text-[#243447] shadow-[0_1px_2px_rgba(36,52,71,0.03)] hover:bg-[#F7FAFC] hover:border-[#69B6E6]/60",
        ghost:
          "text-[#243447] hover:bg-[#EAF5FC] hover:text-[#1B679D]",
        destructive:
          "bg-[#D9534F] text-white shadow-[0_1px_2px_rgba(36,52,71,0.08)] hover:bg-[#C5433F]",
        success:
          "bg-[#229B70] text-white shadow-[0_1px_2px_rgba(36,52,71,0.08)] hover:bg-[#1B835E]",
        warning:
          "bg-[#D99B32] text-white shadow-[0_1px_2px_rgba(36,52,71,0.08)] hover:bg-[#BF8626]",
      },
      size: {
        default: "min-h-11 sm:min-h-10 px-4 py-2",
        sm: "min-h-11 sm:min-h-9 rounded-lg px-3.5 text-sm sm:text-xs",
        lg: "min-h-12 rounded-lg px-6 text-base",
        icon: "h-11 w-11 sm:h-9 sm:w-9 shrink-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
