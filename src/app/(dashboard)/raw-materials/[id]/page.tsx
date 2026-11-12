import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requirePagePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { getRawMaterialDetail } from "@/services/raw-material.service";
import { RawMaterialDetailClient } from "@/components/raw-materials/raw-material-detail-client";

export const dynamic = "force-dynamic";

export default async function RawMaterialDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePagePermission("rawMaterials:view");
  const { id } = await params;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  await dbConnect();

  let detail: Awaited<ReturnType<typeof getRawMaterialDetail>> | null = null;
  try {
    detail = await getRawMaterialDetail(id);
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

  return (
    <RawMaterialDetailClient
      userRole={actor.role}
      initialMaterial={detail.material}
      initialMovements={detail.movements}
      initialPurchases={detail.purchases}
    />
  );
}
