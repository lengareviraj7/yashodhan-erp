import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requirePagePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { getShopSettings } from "@/models/ShopSettings";
import { Supplier } from "@/models/Supplier";
import { hydrateProducts } from "@/services/product.service";
import { listHydratedRawMaterials } from "@/services/raw-material.service";
import { getJobWorkOrderDetail } from "@/services/job-work.service";
import { JobWorkDetailClient } from "@/components/job-work/job-work-detail-client";

export const dynamic = "force-dynamic";

export default async function JobWorkDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePagePermission("jobWork:view");
  const { id } = await params;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  await dbConnect();

  let detail: Awaited<ReturnType<typeof getJobWorkOrderDetail>> | null = null;
  try {
    detail = await getJobWorkOrderDetail(id);
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      detail = null;
    } else {
      throw error;
    }
  }

  if (!detail) {
    notFound();
  }

  const [settings, workerDocs, hydratedProducts, rawMaterials] =
    await Promise.all([
      getShopSettings(),
      Supplier.find({
        partyType: { $in: ["JOB_WORKER", "BOTH"] },
        isActive: true,
        isDeleted: false,
      })
        .select("name city phone defaultStitchingRatePaise")
        .sort({ name: 1 })
        .lean(),
      hydrateProducts({ status: "ACTIVE" }),
      listHydratedRawMaterials({ includeInactive: false }),
    ]);

  return (
    <JobWorkDetailClient
      userRole={actor.role}
      initialOrder={detail.order}
      initialReceipts={detail.receipts}
      initialMovements={detail.stockMovements}
      jobWorker={detail.jobWorker}
      company={detail.company}
      preferredSizes={settings.defaultSizes}
      jobWorkers={workerDocs.map((w) => ({
        _id: w._id.toString(),
        name: w.name,
        city: w.city || "",
        phone: w.phone || "",
        defaultStitchingRatePaise: w.defaultStitchingRatePaise || 0,
      }))}
      products={hydratedProducts.map((p) => ({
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
      }))}
      rawMaterials={rawMaterials.map((m) => ({
        _id: m._id,
        code: m.code,
        name: m.name,
        materialType: m.materialType,
        color: m.color,
        unit: m.unit,
        currentStock: m.currentStock,
        avgCostPerUnitPaise: m.avgCostPerUnitPaise,
      }))}
    />
  );
}
