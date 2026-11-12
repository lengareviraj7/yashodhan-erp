import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { redactProductsForRole } from "@/lib/auth/redact";
import { mergeDistinctStrings } from "@/lib/domain/settings-defaults";
import { RawMaterial } from "@/models/RawMaterial";
import { getShopSettings } from "@/models/ShopSettings";
import { hydrateProducts } from "@/services/product.service";
import { ProductsClient } from "@/components/products/products-client";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const actor = await requirePagePermission("products:view");
  await dbConnect();

  const [settings, rawProducts, rawMaterialFabrics, rawMaterialColors] =
    await Promise.all([
      getShopSettings(),
      hydrateProducts(),
      RawMaterial.distinct("fabricType", { isDeleted: false }),
      RawMaterial.distinct("color", { isDeleted: false }),
    ]);

  const initialProducts = redactProductsForRole(rawProducts, actor.role);

  return (
    <ProductsClient
      userRole={actor.role}
      defaultSizes={settings.defaultSizes}
      sizeCatalog={settings.sizeCatalog}
      productCategories={settings.productCategories}
      fabricTypes={mergeDistinctStrings(
        settings.fabricTypes,
        rawMaterialFabrics.map(String)
      )}
      colorCatalog={mergeDistinctStrings(
        settings.colorCatalog,
        rawMaterialColors.map(String)
      )}
      sleeveTypes={settings.sleeveTypes}
      fitTypes={settings.fitTypes}
      taxCategories={settings.taxCategories}
      defaultGstRate={settings.defaultGstRate}
      defaultLowStockThreshold={settings.lowStockThreshold}
      initialProducts={initialProducts}
    />
  );
}
