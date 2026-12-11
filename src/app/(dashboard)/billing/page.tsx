import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import {
  getBillingBootstrapData,
  listSalesInvoices,
} from "@/services/billing.service";
import { listSalesReturns } from "@/services/sales-return.service";
import { BillingClient } from "@/components/billing/billing-client";

export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const actor = await requirePagePermission("billing:view");
  const { customerId } = await searchParams;

  await dbConnect();

  const [bootstrap, invoiceList, returnList] = await Promise.all([
    getBillingBootstrapData({
      role: actor.role,
      customerId: customerId?.trim() || undefined,
    }),
    listSalesInvoices({
      role: actor.role,
      limit: 50,
    }),
    listSalesReturns({
      role: actor.role,
      limit: 50,
    }),
  ]);

  return (
    <BillingClient
      userRole={actor.role}
      initialBootstrap={bootstrap}
      initialInvoices={invoiceList.invoices}
      initialSummary={invoiceList.summary}
      initialReturns={returnList.returns}
      initialReturnSummary={returnList.summary}
    />
  );
}
