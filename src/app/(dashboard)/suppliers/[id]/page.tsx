import { notFound } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requirePagePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { getSupplierDetail } from "@/services/supplier.service";
import { SupplierDetailClient } from "@/components/suppliers/supplier-detail-client";

export const dynamic = "force-dynamic";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePagePermission("suppliers:view");
  const { id } = await params;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  await dbConnect();

  let detail: Awaited<ReturnType<typeof getSupplierDetail>> | null = null;
  try {
    detail = await getSupplierDetail(id);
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
    <SupplierDetailClient
      userRole={actor.role}
      initialSupplier={detail.supplier}
      initialOpenPurchases={detail.openPurchases}
      initialOpenReceipts={detail.openReceipts}
      initialPurchases={detail.purchases}
      initialProductionReceipts={detail.productionReceipts}
      initialJobWorkSummary={detail.jobWorkSummary}
      initialPayments={detail.payments}
      initialLedgerEntries={detail.ledgerEntries}
    />
  );
}
