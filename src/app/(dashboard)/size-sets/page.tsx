import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { redactProductsForRole } from "@/lib/auth/redact";
import { hydrateProducts } from "@/services/product.service";
import { hydrateSizeSets } from "@/services/size-set.service";
import { SizeSetsClient } from "@/components/size-sets/size-sets-client";

export const dynamic = "force-dynamic";

export default async function SizeSetsPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  const actor = await requirePagePermission("sizeSets:view");
  await dbConnect();

  const resolvedSearchParams = await searchParams;
  const initialProductId =
    typeof resolvedSearchParams?.productId === "string"
      ? resolvedSearchParams.productId.trim()
      : "";

  const [sizeSets, rawProducts] = await Promise.all([
    hydrateSizeSets(),
    hydrateProducts(),
  ]);

  const safeProducts = redactProductsForRole(rawProducts, actor.role);

  return (
    <SizeSetsClient
      userRole={actor.role}
      initialSizeSets={sizeSets}
      products={safeProducts}
      initialProductId={initialProductId}
    />
  );
}
