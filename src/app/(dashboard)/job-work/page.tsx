import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { getShopSettings } from "@/models/ShopSettings";
import { hydrateProducts } from "@/services/product.service";
import { listHydratedRawMaterials } from "@/services/raw-material.service";
import { listJobWorkDashboardData } from "@/services/job-work.service";
import { JobWorkClient } from "@/components/job-work/job-work-client";

export const dynamic = "force-dynamic";

export default async function JobWorkPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const actor = await requirePagePermission("jobWork:view");
  const resolvedSearch = await searchParams;
  await dbConnect();

  const [settings, dashboardData, hydratedProducts, rawMaterials] =
    await Promise.all([
      getShopSettings(),
      listJobWorkDashboardData(),
      hydrateProducts({ status: "ACTIVE" }),
      listHydratedRawMaterials({ includeInactive: false }),
    ]);

  const products = hydratedProducts.map((p) => ({
    _id: p._id,
    styleCode: p.styleCode,
    name: p.name,
    fabricType: p.fabricType,
    colors: p.colors,
    variants: p.variants.map((v) => ({
      _id: v._id,
      sku: v.sku,
      color: v.color,
      size: v.size,
      currentStock: v.currentStock,
      isActive: v.isActive,
    })),
  }));

  const materials = rawMaterials.map((m) => ({
    _id: m._id,
    code: m.code,
    name: m.name,
    materialType: m.materialType,
    color: m.color,
    unit: m.unit,
    currentStock: m.currentStock,
    avgCostPerUnitPaise: m.avgCostPerUnitPaise,
  }));

  const openNew = resolvedSearch.new === "1" || resolvedSearch.new === "true";
  const defaultJobWorkerId =
    typeof resolvedSearch.jobWorkerId === "string"
      ? resolvedSearch.jobWorkerId
      : undefined;

  return (
    <JobWorkClient
      userRole={actor.role}
      company={{
        companyName: settings.companyName,
        address: settings.address || "",
        city: settings.city || "",
        state: settings.state || "",
        phone: settings.phone || "",
        gstin: settings.gstin || "",
      }}
      preferredSizes={settings.defaultSizes}
      initialOrders={dashboardData.orders}
      initialReceipts={dashboardData.receipts}
      initialJobWorkers={dashboardData.jobWorkers}
      initialReport={dashboardData.report}
      products={products}
      rawMaterials={materials}
      initialOpenCreate={openNew}
      defaultJobWorkerId={defaultJobWorkerId}
    />
  );
}
