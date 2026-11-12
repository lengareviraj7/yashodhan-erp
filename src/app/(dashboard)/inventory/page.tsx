import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import {
  getFinishedGoodsInventoryOverview,
  listFinishedGoodsMovements,
} from "@/services/inventory.service";
import { InventoryClient } from "@/components/inventory/inventory-client";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; stockStatus?: string }>;
}) {
  const actor = await requirePagePermission("inventory:view");
  const resolvedParams = await searchParams;
  await dbConnect();

  const canAdjust = hasPermission(actor.role, "inventory:adjust");
  const canViewCost = hasPermission(actor.role, "products:cost");

  const [initialData, mvData] = await Promise.all([
    getFinishedGoodsInventoryOverview({
      stockStatus: resolvedParams.stockStatus ?? null,
      canViewCost,
    }),
    listFinishedGoodsMovements({
      limit: 150,
      canViewCost,
    }),
  ]);

  return (
    <InventoryClient
      initialData={initialData}
      initialMovements={mvData.movements}
      initialMovementSummary={mvData.summary}
      canAdjust={canAdjust}
      canViewCost={canViewCost}
      initialTab={resolvedParams.tab || "products"}
    />
  );
}
