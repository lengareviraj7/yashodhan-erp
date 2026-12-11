import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/errors";
import { getSalesInvoiceDetail } from "@/services/billing.service";
import { normalizePrintFormat } from "@/lib/format";
import { InvoicePrintView } from "@/components/billing/invoice-print-view";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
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
    if (error instanceof ApiError && (error.statusCode === 404 || error.statusCode === 400)) {
      notFound();
    }
    throw error;
  }

  const settingsFmt = detail.shopSettings.defaultPrintFormat;
  const fallbackFmt =
    settingsFmt === "THERMAL_80" || settingsFmt === "A4"
      ? settingsFmt
      : "CLASSIC";
  const initialFormat = normalizePrintFormat(format, fallbackFmt);

  return (
    <InvoicePrintView
      invoice={detail.invoice}
      shopSettings={detail.shopSettings}
      initialFormat={initialFormat}
      autoPrint={print === "1" || print === "true"}
      canReturn={hasPermission(actor.role, "billing:create")}
      canRestore={hasPermission(actor.role, "financial:modify")}
    />
  );
}
