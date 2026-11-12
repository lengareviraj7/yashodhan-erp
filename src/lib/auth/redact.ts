import { hasPermission } from "@/lib/auth/permissions";
import type { HydratedProductDTO } from "@/services/product.service";
import type { UserRole } from "@/types/next-auth";

/**
 * Strips confidential purchase/manufacturing cost fields from products
 * when the authenticated role lacks `products:cost` permission.
 */
export function redactProductsForRole(
  products: HydratedProductDTO[],
  role: UserRole
): HydratedProductDTO[] {
  if (hasPermission(role, "products:cost")) {
    return products;
  }

  return products.map((product) => ({
    ...product,
    sizes: product.sizes.map((size) => {
      const safeSize = { ...size };
      delete safeSize.costPricePaise;
      return safeSize;
    }),
    variants: product.variants.map((variant) => {
      const safeVariant = { ...variant };
      delete safeVariant.costPricePaise;
      return safeVariant;
    }),
  }));
}

/**
 * Strips confidential cost/valuation fields from stock movement rows
 * when the authenticated role lacks `products:cost` permission.
 */
export function redactStockMovementsForRole<
  T extends Record<string, unknown>,
>(movements: T[], role: UserRole): T[] {
  if (hasPermission(role, "products:cost")) {
    return movements;
  }

  return movements.map((movement) => {
    const safeRow = { ...movement };
    delete safeRow.unitCostPaise;
    delete safeRow.totalValuePaise;
    return safeRow;
  });
}
