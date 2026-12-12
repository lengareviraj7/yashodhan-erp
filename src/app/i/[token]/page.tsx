import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  checkAndConsumePublicInvoiceRateLimit,
  extractClientIp,
} from "@/lib/auth/rate-limit";
import { getPublicInvoiceByToken } from "@/services/public-invoice.service";
import { InvoicePrintView } from "@/components/billing/invoice-print-view";
import { PublicInvoiceUnavailable } from "@/components/billing/public-invoice-unavailable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Wholesale Invoice",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const headerList = await headers();
  const ip = extractClientIp(headerList);
  const rate = await checkAndConsumePublicInvoiceRateLimit(ip);

  if (!rate.allowed) {
    return <PublicInvoiceUnavailable />;
  }

  const data = await getPublicInvoiceByToken(token);
  if (!data) {
    return <PublicInvoiceUnavailable />;
  }

  return (
    <main className="min-h-screen bg-[#F7FAFC] px-3 py-4 sm:px-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-5xl print:max-w-none">
        <InvoicePrintView
          invoice={data.invoice}
          shopSettings={data.shopSettings}
          isPublicView
        />
      </div>
    </main>
  );
}
