import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { getShopSettings } from "@/models/ShopSettings";
import { Supplier } from "@/models/Supplier";
import { RawMaterial } from "@/models/RawMaterial";
import { listFabricPurchases } from "@/services/purchase.service";
import { PurchasesClient } from "@/components/purchases/purchases-client";

export const dynamic = "force-dynamic";

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const actor = await requirePagePermission("purchases:view");
  const resolvedSearch = await searchParams;
  await dbConnect();

  const [settings, supDocs, matDocs, initialPurchases] = await Promise.all([
    getShopSettings(),
    Supplier.find({
      partyType: { $in: ["FABRIC_SUPPLIER", "BOTH"] },
      isActive: true,
      isDeleted: false,
    })
      .select("name city stateCode outstandingPayablePaise")
      .sort({ name: 1 })
      .lean(),
    RawMaterial.find({ isDeleted: false, isActive: true })
      .select(
        "code name color unit currentStock avgCostPerUnitPaise lastPurchaseRatePaise gstRate"
      )
      .sort({ name: 1 })
      .lean(),
    listFabricPurchases({ limit: 150 }),
  ]);

  const suppliers = supDocs.map((s) => ({
    _id: s._id.toString(),
    name: s.name,
    city: s.city || "",
    stateCode: s.stateCode || "27",
    outstandingPayablePaise: s.outstandingPayablePaise || 0,
  }));

  const materials = matDocs.map((m) => ({
    _id: m._id.toString(),
    code: m.code,
    name: m.name,
    color: m.color || "",
    unit: m.unit,
    currentStock: m.currentStock,
    avgCostPerUnitPaise: m.avgCostPerUnitPaise || 0,
    lastPurchaseRatePaise: m.lastPurchaseRatePaise || 0,
    gstRate: m.gstRate ?? 5,
  }));

  const openNew = resolvedSearch.new === "1" || resolvedSearch.new === "true";
  const defaultSupplierId =
    typeof resolvedSearch.supplierId === "string"
      ? resolvedSearch.supplierId
      : undefined;
  const defaultRawMaterialId =
    typeof resolvedSearch.rawMaterialId === "string"
      ? resolvedSearch.rawMaterialId
      : undefined;

  return (
    <PurchasesClient
      userRole={actor.role}
      companyStateCode={settings.stateCode || "27"}
      taxCategories={settings.taxCategories}
      suppliers={suppliers}
      materials={materials}
      initialPurchases={initialPurchases}
      initialOpenCreate={openNew}
      defaultSupplierId={defaultSupplierId}
      defaultRawMaterialId={defaultRawMaterialId}
    />
  );
}
