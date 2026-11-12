export interface TaxCategoryConfig {
  code: string;
  name: string;
  hsnCode: string;
  gstRate: number;
  description: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface SizeCatalogItem {
  code: string;
  label: string;
  isActive: boolean;
  sortOrder: number;
}

export interface NamedCodeOption {
  code: string;
  label: string;
}

export type ShopDateFormat = "DD/MM/YYYY" | "DD MMM YYYY" | "YYYY-MM-DD";
export type ShopCurrencyCode = "INR";
export type ShopDefaultPaymentMethod =
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER"
  | "CHEQUE"
  | "CREDIT";

export const STANDARD_DEFAULT_SIZES = [
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "3XL",
] as const;

export const DEFAULT_PRODUCT_CATEGORIES = [
  "Casual",
  "Formal",
  "Linen",
  "Checks",
  "Printed",
  "Party Wear",
  "Denim",
] as const;

export const DEFAULT_FABRIC_TYPES = [
  "Cotton",
  "Linen",
  "Oxford Cotton",
  "Poplin",
  "Twill",
  "Denim",
  "Rayon",
] as const;

export const DEFAULT_COLOR_CATALOG = [
  "Black",
  "White",
  "Navy Blue",
  "Sky Blue",
  "Olive Green",
  "Maroon",
  "Beige",
  "Grey",
  "Light Blue",
] as const;

export const DEFAULT_SLEEVE_TYPES: NamedCodeOption[] = [
  { code: "FULL_SLEEVE", label: "Full Sleeve" },
  { code: "HALF_SLEEVE", label: "Half Sleeve" },
];

export const DEFAULT_FIT_TYPES: NamedCodeOption[] = [
  { code: "REGULAR_FIT", label: "Regular Fit" },
  { code: "SLIM_FIT", label: "Slim Fit" },
  { code: "TAILORED_FIT", label: "Tailored Fit" },
];

export function normalizeStringOptionList(
  incoming?: readonly string[] | null,
  fallback: readonly string[] = []
): string[] {
  const source = incoming && incoming.length > 0 ? incoming : fallback;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of source) {
    const val = (raw ?? "").trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out.length > 0 ? out : [...fallback];
}

export function normalizeNamedOptionList(
  incoming?: readonly Partial<NamedCodeOption>[] | null,
  fallback: readonly NamedCodeOption[] = []
): NamedCodeOption[] {
  const source = incoming && incoming.length > 0 ? incoming : fallback;
  const seen = new Set<string>();
  const out: NamedCodeOption[] = [];
  for (const row of source) {
    const label = (row.label ?? row.code ?? "").trim().slice(0, 60);
    const rawCode = (row.code ?? label)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
    if (!rawCode && !label) continue;
    const code = rawCode || label.toUpperCase();
    if (seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      label: label || formatOptionCodeLabel(code),
    });
  }
  return out.length > 0 ? out : fallback.map((o) => ({ ...o }));
}

export function formatOptionCodeLabel(code: string): string {
  const clean = (code ?? "").trim();
  if (!clean) return "";
  if (!clean.includes("_") && /[a-z]/.test(clean)) return clean;
  return clean
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export function mergeDistinctStrings(
  ...lists: Array<readonly string[] | undefined | null>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const val = (raw ?? "").trim();
      if (!val) continue;
      const key = val.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(val);
    }
  }
  return out;
}

export function mergeNamedCodeOptions(
  configured?: readonly NamedCodeOption[] | null,
  observedValues?: readonly string[] | null,
  fallback: readonly NamedCodeOption[] = []
): NamedCodeOption[] {
  const base =
    configured && configured.length > 0
      ? configured.map((o) => ({ code: o.code, label: o.label }))
      : fallback.map((o) => ({ code: o.code, label: o.label }));
  const seen = new Set(base.map((o) => o.code.trim().toUpperCase()));

  for (const raw of observedValues ?? []) {
    const clean = (raw ?? "").trim();
    if (!clean) continue;
    const upper = clean.toUpperCase();
    const normalizedKey = upper.replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (
      seen.has(upper) ||
      seen.has(normalizedKey) ||
      base.some((b) => b.label.toLowerCase() === clean.toLowerCase())
    ) {
      continue;
    }
    seen.add(upper);
    base.push({
      code: clean,
      label: formatOptionCodeLabel(clean),
    });
  }
  return base;
}

export function resolveNamedOptionLabel(
  value: string,
  options?: readonly NamedCodeOption[] | null
): string {
  const clean = (value ?? "").trim();
  if (!clean) return "";
  const match = options?.find(
    (o) =>
      o.code.toLowerCase() === clean.toLowerCase() ||
      o.label.toLowerCase() === clean.toLowerCase()
  );
  return match?.label ?? formatOptionCodeLabel(clean);
}

export const DEFAULT_TAX_CATEGORIES: TaxCategoryConfig[] = [
  {
    code: "APPAREL_5",
    name: "Apparel Standard (5%)",
    hsnCode: "6205",
    gstRate: 5,
    description: "Wholesale shirts & fabrics standard GST slab",
    isDefault: true,
    isActive: true,
  },
  {
    code: "APPAREL_12",
    name: "Premium Apparel (12%)",
    hsnCode: "6205",
    gstRate: 12,
    description: "Higher-value shirts above ₹1,000 per piece",
    isDefault: false,
    isActive: true,
  },
  {
    code: "EXEMPT_0",
    name: "Exempt / Zero-Rated (0%)",
    hsnCode: "6205",
    gstRate: 0,
    description: "Tax-exempt fabric or commercial non-GST supply",
    isDefault: false,
    isActive: true,
  },
  {
    code: "SERVICES_18",
    name: "Job / Packaging Services (18%)",
    hsnCode: "9988",
    gstRate: 18,
    description: "Contract stitching, trims, or auxiliary charges",
    isDefault: false,
    isActive: true,
  },
];

export function buildDefaultSizeCatalog(
  sizes: readonly string[] = STANDARD_DEFAULT_SIZES
): SizeCatalogItem[] {
  const seen = new Set<string>();
  const out: SizeCatalogItem[] = [];
  for (const raw of sizes) {
    const code = raw.trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      label: code,
      isActive: true,
      sortOrder: out.length,
    });
  }
  if (out.length === 0) {
    return STANDARD_DEFAULT_SIZES.map((code, idx) => ({
      code,
      label: code,
      isActive: true,
      sortOrder: idx,
    }));
  }
  return out;
}

/**
 * Keeps `sizeCatalog` (all configured sizes with active flags & sort order) and
 * `defaultSizes` (ordered list of active size codes consumed by product/set/report modules)
 * strictly synchronized.
 */
export function normalizeSizeConfiguration(params: {
  existingCatalog?: readonly Partial<SizeCatalogItem>[] | null;
  incomingCatalog?: readonly Partial<SizeCatalogItem>[] | null;
  incomingDefaultSizes?: readonly string[] | null;
}): {
  sizeCatalog: SizeCatalogItem[];
  defaultSizes: string[];
} {
  if (params.incomingCatalog && params.incomingCatalog.length > 0) {
    const seen = new Set<string>();
    const normalized: SizeCatalogItem[] = [];
    for (const row of params.incomingCatalog) {
      const code = (row.code ?? "").trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      normalized.push({
        code,
        label: (row.label ?? code).trim() || code,
        isActive: row.isActive !== false,
        sortOrder:
          typeof row.sortOrder === "number" && Number.isFinite(row.sortOrder)
            ? row.sortOrder
            : normalized.length,
      });
    }
    normalized.sort((a, b) => a.sortOrder - b.sortOrder);
    const reindexed = normalized.map((item, idx) => ({
      ...item,
      sortOrder: idx,
    }));
    const activeCodes = reindexed.filter((i) => i.isActive).map((i) => i.code);
    if (activeCodes.length > 0) {
      return { sizeCatalog: reindexed, defaultSizes: activeCodes };
    }
    // Never leave zero active sizes
    if (reindexed.length > 0) {
      reindexed[0] = { ...reindexed[0], isActive: true };
      return { sizeCatalog: reindexed, defaultSizes: [reindexed[0].code] };
    }
  }

  const baseActive = Array.from(
    new Set(
      (params.incomingDefaultSizes ?? STANDARD_DEFAULT_SIZES)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const safeActive =
    baseActive.length > 0 ? baseActive : [...STANDARD_DEFAULT_SIZES];

  const existingMap = new Map<string, Partial<SizeCatalogItem>>();
  for (const row of params.existingCatalog ?? []) {
    const code = (row.code ?? "").trim().toUpperCase();
    if (code && !existingMap.has(code)) {
      existingMap.set(code, row);
    }
  }

  const catalog: SizeCatalogItem[] = safeActive.map((code, idx) => ({
    code,
    label: (existingMap.get(code)?.label ?? code).trim() || code,
    isActive: true,
    sortOrder: idx,
  }));

  // Preserve previously configured inactive sizes at the end so admin can reactivate them later
  for (const [code, row] of existingMap.entries()) {
    if (!safeActive.includes(code)) {
      catalog.push({
        code,
        label: (row.label ?? code).trim() || code,
        isActive: false,
        sortOrder: catalog.length,
      });
    }
  }

  return {
    sizeCatalog: catalog,
    defaultSizes: safeActive,
  };
}

export function normalizeTaxCategories(
  incoming?: readonly Partial<TaxCategoryConfig>[] | null,
  fallbackDefaultGstRate = 5
): {
  taxCategories: TaxCategoryConfig[];
  defaultGstRate: number;
} {
  const source =
    incoming && incoming.length > 0 ? incoming : DEFAULT_TAX_CATEGORIES;

  const seenCodes = new Set<string>();
  const cleaned: TaxCategoryConfig[] = [];

  for (const row of source) {
    const rawCode = (row.code ?? row.name ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, "_")
      .slice(0, 32);
    const code = rawCode || `TAX_${cleaned.length + 1}`;
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);

    const rate =
      typeof row.gstRate === "number" &&
      Number.isFinite(row.gstRate) &&
      row.gstRate >= 0 &&
      row.gstRate <= 40
        ? Math.round(row.gstRate * 100) / 100
        : 5;

    cleaned.push({
      code,
      name: (row.name ?? `GST ${rate}%`).trim().slice(0, 80) || `GST ${rate}%`,
      hsnCode: (row.hsnCode ?? "6205").trim().slice(0, 20) || "6205",
      gstRate: rate,
      description: (row.description ?? "").trim().slice(0, 200),
      isDefault: Boolean(row.isDefault),
      isActive: row.isActive !== false,
    });
  }

  if (cleaned.length === 0) {
    return {
      taxCategories: DEFAULT_TAX_CATEGORIES,
      defaultGstRate: fallbackDefaultGstRate,
    };
  }

  // Ensure at least one active item if any exist
  if (!cleaned.some((c) => c.isActive)) {
    cleaned[0].isActive = true;
  }

  // Ensure exactly one active default
  const explicitDefault = cleaned.find((c) => c.isDefault && c.isActive);
  const resolvedDefault =
    explicitDefault ?? cleaned.find((c) => c.isActive) ?? cleaned[0];

  const finalCategories = cleaned.map((c) => ({
    ...c,
    isDefault: c.code === resolvedDefault.code,
  }));

  return {
    taxCategories: finalCategories,
    defaultGstRate: resolvedDefault.gstRate,
  };
}

export interface SelectableTaxOption {
  code: string;
  label: string;
  gstRate: number;
  hsnCode: string;
}

export function buildTaxSelectOptions(
  categories?: readonly TaxCategoryConfig[] | null,
  currentRate?: number
): SelectableTaxOption[] {
  const source =
    categories && categories.length > 0 ? categories : DEFAULT_TAX_CATEGORIES;
  const active = source.filter((c) => c.isActive);
  const base = active.length > 0 ? active : DEFAULT_TAX_CATEGORIES;

  const byRate = new Map<number, SelectableTaxOption>();
  for (const cat of base) {
    if (!byRate.has(cat.gstRate)) {
      byRate.set(cat.gstRate, {
        code: cat.code,
        label: `${cat.gstRate}% — ${cat.name} (HSN ${cat.hsnCode})`,
        gstRate: cat.gstRate,
        hsnCode: cat.hsnCode,
      });
    }
  }

  if (
    typeof currentRate === "number" &&
    Number.isFinite(currentRate) &&
    !byRate.has(currentRate)
  ) {
    byRate.set(currentRate, {
      code: `CUSTOM_${currentRate}`,
      label: `${currentRate}% GST`,
      gstRate: currentRate,
      hsnCode: "6205",
    });
  }

  return Array.from(byRate.values()).sort((a, b) => a.gstRate - b.gstRate);
}
