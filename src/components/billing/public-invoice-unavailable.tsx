import React from "react";
import { FileX2 } from "lucide-react";

/**
 * Intentionally generic error view for `/i/[token]` so invalid, expired,
 * revoked, or cancelled invoice links return an identical response.
 */
export function PublicInvoiceUnavailable() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7FAFC] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[#E4ECF2] bg-white p-6 text-center shadow-[0_2px_10px_rgba(36,52,71,0.06)]">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF5FC] text-[#1B679D]">
          <FileX2 className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-[#243447]">
          Invoice link not available
        </h1>
        <p className="mt-2 text-sm text-[#556477]">
          This bill link may have expired, been revoked, or is no longer active.
          Please contact the seller for an updated invoice link.
        </p>
      </section>
    </main>
  );
}
