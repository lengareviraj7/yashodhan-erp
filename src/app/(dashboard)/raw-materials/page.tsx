import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { getShopSettings } from "@/models/ShopSettings";
import { listHydratedRawMaterials } from "@/services/raw-material.service";
import { RawMaterialsClient } from "@/components/raw-materials/raw-materials-client";

export const dynamic = "force-dynamic";

export default async function RawMaterialsPage() {
  const actor = await requirePagePermission("rawMaterials:view");
  await dbConnect();

  const [settings, initialMaterials] = await Promise.all([
    getShopSettings(),
    listHydratedRawMaterials({
      includeInactive: true,
    }),
  ]);

  return (
    <RawMaterialsClient
      userRole={actor.role}
      taxCategories={settings.taxCategories}
      defaultGstRate={settings.defaultGstRate}
      defaultReorderLevel={settings.rawMaterialLowStockThreshold}
      fabricTypes={settings.fabricTypes}
      colorCatalog={settings.colorCatalog}
      initialMaterials={initialMaterials}
    />
  );
}
