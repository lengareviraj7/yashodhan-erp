import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 sm:h-10 w-full rounded-lg border border-[#E4ECF2] bg-white px-3.5 py-2 text-base sm:text-sm text-[#243447] placeholder:text-[#718096]/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2787C9]/25 focus-visible:border-[#2787C9] disabled:cursor-not-allowed disabled:bg-[#F7FAFC] disabled:text-[#718096]",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };
