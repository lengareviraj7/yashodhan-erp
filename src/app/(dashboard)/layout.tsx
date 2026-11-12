import { getAuthenticatedPageUser } from "@/lib/auth-guards";
import { getShopSettings } from "@/models/ShopSettings";
import { ErpShell } from "@/components/layout/erp-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedPageUser();
  const settings = await getShopSettings();

  return (
    <ErpShell user={user} companyName={settings.companyName}>
      {children}
    </ErpShell>
  );
}
