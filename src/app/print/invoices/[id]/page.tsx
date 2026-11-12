import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { ApiError } from "@/lib/errors";
import { getSalesInvoiceDetail } from "@/services/billing.service";
import { normalizePrintFormat } from "@/lib/format";
import { InvoicePrintView } from "@/components/billing/invoice-print-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Print Wholesale Invoice",
};

export default async function DedicatedInvoicePrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string; print?: string }>;
}) {
  const actor = await requirePagePermission("billing:view");
  const { id } = await params;
  const { format, print } = await searchParams;

  await dbConnect();

  let detail;
  try {
    detail = await getSalesInvoiceDetail(id, actor.role);
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.statusCode === 404 || error.statusCode === 400)
    ) {
      notFound();
    }
    throw error;
  }

  const initialFormat = normalizePrintFormat(
    format,
    detail.shopSettings.defaultPrintFormat || "A5"
  );

  return (
    <InvoicePrintView
      invoice={detail.invoice}
      shopSettings={detail.shopSettings}
      initialFormat={initialFormat}
      isDedicatedPrintPage
      autoPrint={print === "1" || print === "true"}
      backHref={`/billing/${detail.invoice._id}`}
      backLabel={`Back to ${detail.invoice.invoiceNumber}`}
    />
  );
}
