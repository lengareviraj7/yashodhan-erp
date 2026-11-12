import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { objectIdSchema } from "@/lib/validation/common";
import { getProductInventoryDetail } from "@/services/inventory.service";
import { InventoryProductDetailClient } from "@/components/inventory/inventory-product-detail-client";

export const dynamic = "force-dynamic";

export default async function InventoryProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePagePermission("inventory:view");
  const { id } = await params;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  await dbConnect();
  const canAdjust = hasPermission(actor.role, "inventory:adjust");
  const canViewCost = hasPermission(actor.role, "products:cost");
  const detail = await getProductInventoryDetail(id, canViewCost);

  if (!detail) {
    notFound();
  }

  return (
    <InventoryProductDetailClient
      initialProduct={detail.product}
      initialMovements={detail.movements}
      initialMovementSummary={detail.movementSummary}
      canAdjust={canAdjust}
      canViewCost={canViewCost}
    />
  );
}
