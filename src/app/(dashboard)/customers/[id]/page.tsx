import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth-guards";
import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { objectIdSchema } from "@/lib/validation/common";
import { getCustomerProfile } from "@/services/customer.service";
import { getShopSettings } from "@/models/ShopSettings";
import { serializeBillingShopHeader } from "@/services/billing.service";
import { CustomerDetailClient } from "@/components/customers/customer-detail-client";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; from?: string; to?: string }>;
}) {
  const actor = await requirePagePermission("customers:view");
  const { id } = await params;
  const sp = await searchParams;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  await dbConnect();
  let profile;
  try {
    profile = await getCustomerProfile(id, {
      from: sp.from,
      to: sp.to,
    });
  } catch (err) {
    if (err instanceof ApiError && err.statusCode === 404) {
      notFound();
    }
    throw err;
  }

  const settings = await getShopSettings();

  return (
    <CustomerDetailClient
      userRole={actor.role}
      initialProfile={profile}
      initialTab={sp.tab || "ledger"}
      shopSettings={serializeBillingShopHeader(settings)}
    />
  );
}
