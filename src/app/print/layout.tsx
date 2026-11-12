import React from "react";

export default function DedicatedPrintLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-[#F4F8FB] px-3 py-4 text-[#1B2634] sm:px-6 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-4xl print:max-w-none">{children}</div>
    </div>
  );
}
