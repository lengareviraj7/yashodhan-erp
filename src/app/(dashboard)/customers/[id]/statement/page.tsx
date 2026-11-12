import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth-guards";
import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { objectIdSchema } from "@/lib/validation/common";
import { getShopSettings } from "@/models/ShopSettings";
import { getCustomerProfile } from "@/services/customer.service";
import { CustomerStatementPrintClient } from "@/components/customers/customer-statement-print-client";

export const dynamic = "force-dynamic";

export default async function CustomerStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    from?: string;
    to?: string;
    entryType?: string;
    print?: string;
  }>;
}) {
  await requirePagePermission("customers:view");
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
      entryType: sp.entryType,
    });
  } catch (err) {
    if (err instanceof ApiError && err.statusCode === 404) {
      notFound();
    }
    throw err;
  }

  const settings = await getShopSettings();

  return (
    <CustomerStatementPrintClient
      company={{
        companyName: settings.companyName,
        address: settings.address || "",
        city: settings.city || "",
        state: settings.state || "",
        phone: settings.phone || "",
        gstin: settings.gstin || "",
      }}
      profile={profile}
      autoPrint={sp.print === "1"}
    />
  );
}
