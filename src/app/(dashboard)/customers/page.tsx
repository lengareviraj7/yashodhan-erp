import { requirePagePermission } from "@/lib/auth-guards";
import { dbConnect } from "@/lib/db";
import { listCustomers } from "@/services/customer.service";
import { CustomersClient } from "@/components/customers/customers-client";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const actor = await requirePagePermission("customers:view");
  await dbConnect();

  const data = await listCustomers();

  return (
    <CustomersClient
      userRole={actor.role}
      initialCustomers={data.customers}
      initialSummary={data.summary}
      initialVillages={data.villages}
    />
  );
}
