import { ApiError } from "@/lib/errors";
import { roundRupeePaise, rupeesToPaise } from "@/lib/format";
import type { SizeSetDiscountType } from "@/models/SizeSet";

export interface SizeSpecInput {
  size: string;
  wholesalePrice: number;
  mrp?: number;
  estimatedCost?: number;
  minStockLevel?: number;
  isActive?: boolean;
}

export interface ProductVariantInput {
  _id?: string;
  color: string;
  size: string;
  sku?: string;
  openingStock?: number;
  adjustedStock?: number;
  currentStock?: number;
  unitCost: number;
  wholesalePrice: number;
  mrp?: number;
  minStockLevel?: number;
  isActive?: boolean;
}

export interface SizeSetInput {
  _id?: string;
  name: string;
  code: string;
  color?: string;
  items: Array<{ size: string; qty: number }>;
  discountType?: SizeSetDiscountType;
  discountValue?: number;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface ComputedSizeSpec {
  size: string;
  wholesaleRatePaise: number;
  mrpPaise: number;
  costPricePaise: number;
  minStockLevel: number;
  isActive: boolean;
}

export interface ComputedSizeSet {
  _id?: string;
  name: string;
  code: string;
  color?: string;
  items: Array<{ size: string; qty: number }>;
  totalShirtsPerSet: number;
  computedSetPricePaise: number;
  discountType: SizeSetDiscountType;
  discountPaise: number;
  discountPercentBps: number;
  discountAmountPaise: number;
  finalSetPricePaise: number;
  isDefault: boolean;
  isActive: boolean;
}

const STANDARD_SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "4XL",
  "5XL",
  "6XL",
  "34",
  "36",
  "38",
  "40",
  "42",
  "44",
  "46",
  "48",
  "50",
];

export function compareShirtSizes(
  a: string,
  b: string,
  preferredOrder?: readonly string[]
): number {
  const normA = a.trim().toUpperCase();
  const normB = b.trim().toUpperCase();
  if (normA === normB) return 0;

  if (preferredOrder && preferredOrder.length > 0) {
    const upperOrder = preferredOrder.map((s) => s.trim().toUpperCase());
    const idxA = upperOrder.indexOf(normA);
    const idxB = upperOrder.indexOf(normB);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
  }

  const stdA = STANDARD_SIZE_ORDER.indexOf(normA);
  const stdB = STANDARD_SIZE_ORDER.indexOf(normB);
  if (stdA !== -1 && stdB !== -1) return stdA - stdB;
  if (stdA !== -1) return -1;
  if (stdB !== -1) return 1;

  const numA = Number(normA);
  const numB = Number(normB);
  if (Number.isFinite(numA) && Number.isFinite(numB)) {
    return numA - numB;
  }

  return normA.localeCompare(normB);
}

const COLOR_SKU_ABBR: Record<string, string> = {
  BLACK: "BLK",
  WHITE: "WHT",
  "NAVY BLUE": "NVY",
  NAVY: "NVY",
  "SKY BLUE": "SKY",
  "OLIVE GREEN": "OLV",
  OLIVE: "OLV",
  MAROON: "MRN",
  BEIGE: "BGE",
  GREY: "GRY",
  GRAY: "GRY",
  CHARCOAL: "CHR",
  "LIGHT BLUE": "LBL",
  PINK: "PNK",
  RED: "RED",
  GREEN: "GRN",
  BLUE: "BLU",
  CREAM: "CRM",
  KHAKI: "KHK",
  BROWN: "BRN",
  MUSTARD: "MST",
  TEAL: "TEL",
};

export function suggestShortColorCode(color: string): string {
  const normalized = color.trim().toUpperCase().replace(/\s+/g, " ");
  if (!normalized) return "STD";
  if (COLOR_SKU_ABBR[normalized]) {
    return COLOR_SKU_ABBR[normalized];
  }
  const words = normalized.replace(/[^A-Z0-9 ]+/g, "").split(" ").filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w.slice(0, 2))
      .join("")
      .slice(0, 5);
  }
  return (words[0] || "STD").slice(0, 4);
}

export function suggestShortVariantSku(
  styleCode: string,
  color: string,
  size: string
): string {
  const cleanStyle = styleCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const cleanColor = suggestShortColorCode(color);
  const cleanSize = size
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  return `${cleanStyle || "STYLE"}-${cleanColor}-${cleanSize || "SZ"}`;
}

export function buildVariantSku(
  styleCode: string,
  color: string,
  size: string
): string {
  const cleanStyle = styleCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const cleanColor =
    color
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "") || "STD";
  const cleanSize = size
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  return `${cleanStyle}-${cleanColor}-${cleanSize}`;
}

export function calculateSizeSetRatePaise(
  items: Array<{ wholesaleRatePaise: number; qty: number }>
): number {
  return items.reduce((sum, it) => {
    const rate = Math.trunc(it.wholesaleRatePaise);
    const qty = Math.trunc(it.qty);
    return sum + rate * qty;
  }, 0);
}

export function normalizeSizeSetDiscount(params: {
  calculatedSetPricePaise: number;
  discountType?: SizeSetDiscountType;
  discountValue?: number;
}): {
  discountType: SizeSetDiscountType;
  discountPaise: number;
  discountPercentBps: number;
} {
  const type = params.discountType ?? "NONE";
  const rawVal = Number(params.discountValue ?? 0);

  if (!Number.isFinite(rawVal) || rawVal < 0) {
    throw new ApiError(400, "Discount value cannot be negative");
  }

  if (type === "NONE" || rawVal === 0) {
    return {
      discountType: "NONE",
      discountPaise: 0,
      discountPercentBps: 0,
    };
  }

  if (type === "FIXED") {
    const discountPaise = rupeesToPaise(rawVal);
    if (discountPaise > params.calculatedSetPricePaise) {
      throw new ApiError(
        400,
        "Set discount cannot exceed the calculated set price"
      );
    }
    return {
      discountType: "FIXED",
      discountPaise,
      discountPercentBps: 0,
    };
  }

  if (rawVal > 100) {
    throw new ApiError(400, "Percentage discount cannot exceed 100%");
  }

  return {
    discountType: "PERCENT",
    discountPaise: 0,
    discountPercentBps: Math.round(rawVal * 100),
  };
}

export function calculateSizeSetPricingPaise(params: {
  items: Array<{ wholesaleRatePaise: number; qty: number }>;
  discountType?: SizeSetDiscountType;
  discountPaise?: number;
  discountPercentBps?: number;
}): {
  calculatedSetPricePaise: number;
  discountAmountPaise: number;
  finalSetPricePaise: number;
} {
  const calculatedSetPricePaise = calculateSizeSetRatePaise(params.items);
  const type = params.discountType ?? "NONE";

  let discountAmountPaise = 0;
  if (type === "FIXED") {
    discountAmountPaise = Math.min(
      calculatedSetPricePaise,
      Math.max(0, Math.trunc(params.discountPaise ?? 0))
    );
  } else if (type === "PERCENT") {
    const bps = Math.min(10000, Math.max(0, Math.trunc(params.discountPercentBps ?? 0)));
    discountAmountPaise = Math.min(
      calculatedSetPricePaise,
      Math.round((calculatedSetPricePaise * bps) / 10000)
    );
  }

  const finalSetPricePaise = Math.max(
    0,
    calculatedSetPricePaise - discountAmountPaise
  );

  return {
    calculatedSetPricePaise,
    discountAmountPaise,
    finalSetPricePaise,
  };
}

export function calculateAvailableCompleteSets(
  items: Array<{
    size: string;
    qty: number;
    currentStock: number;
    isVariantActive?: boolean;
  }>
): {
  availableCompleteSets: number;
  limitingSize: string | null;
} {
  if (items.length === 0) {
    return { availableCompleteSets: 0, limitingSize: null };
  }

  let minSets = Number.POSITIVE_INFINITY;
  let limitingSize: string | null = null;

  for (const item of items) {
    const qtyRequired = Math.max(1, Math.trunc(item.qty));
    const stock = item.isVariantActive === false ? 0 : Math.max(0, Math.trunc(item.currentStock));
    const possible = Math.floor(stock / qtyRequired);
    if (possible < minSets) {
      minSets = possible;
      limitingSize = item.size;
    }
  }

  return {
    availableCompleteSets: Number.isFinite(minSets) ? minSets : 0,
    limitingSize,
  };
}

export function normalizeAndValidateProductSizes(
  rawSizes: SizeSpecInput[]
): ComputedSizeSpec[] {
  const seen = new Set<string>();
  const normalized: ComputedSizeSpec[] = [];

  for (const s of rawSizes) {
    const size = s.size.trim().toUpperCase();
    if (!size) {
      throw new ApiError(400, "Size label cannot be empty");
    }
    if (seen.has(size)) {
      throw new ApiError(400, `Duplicate size "${size}" on product`);
    }
    seen.add(size);

    if (!Number.isFinite(s.wholesalePrice) || s.wholesalePrice < 0) {
      throw new ApiError(
        400,
        `Wholesale price for size ${size} cannot be negative`
      );
    }

    const wholesaleRatePaise = rupeesToPaise(s.wholesalePrice);
    const mrpPaise = rupeesToPaise(s.mrp ?? s.wholesalePrice);
    const costPricePaise = rupeesToPaise(s.estimatedCost ?? 0);

    normalized.push({
      size,
      wholesaleRatePaise,
      mrpPaise,
      costPricePaise,
      minStockLevel: Math.max(0, Math.trunc(s.minStockLevel ?? 10)),
      isActive: s.isActive ?? true,
    });
  }

  if (normalized.filter((s) => s.isActive).length === 0) {
    throw new ApiError(400, "At least one active size is required");
  }

  return normalized;
}

export function computeProductSizeSets(
  sizes: ComputedSizeSpec[],
  rawSets: SizeSetInput[],
  allowedColors?: string[]
): ComputedSizeSet[] {
  const sizeMap = new Map<string, ComputedSizeSpec>();
  for (const s of sizes) {
    sizeMap.set(s.size.toUpperCase(), s);
  }

  const colorLookup = new Map<string, string>();
  if (allowedColors) {
    for (const c of allowedColors) {
      colorLookup.set(c.trim().toLowerCase(), c.trim());
    }
  }

  const seenSetKeys = new Set<string>();
  let defaultFound = false;

  return rawSets.map((setInput) => {
    const code = setInput.code.trim().toUpperCase();
    if (!code) {
      throw new ApiError(400, "Size set code cannot be empty");
    }

    const requestedColor = setInput.color?.trim() ?? "";
    let resolvedColor: string | undefined;
    if (requestedColor) {
      if (colorLookup.size > 0) {
        const matched = colorLookup.get(requestedColor.toLowerCase());
        if (!matched) {
          throw new ApiError(
            400,
            `Color "${requestedColor}" in set "${setInput.name}" is not configured for this product`
          );
        }
        resolvedColor = matched;
      } else {
        resolvedColor = requestedColor;
      }
    }

    const setKey = `${code}::${(resolvedColor ?? "").toLowerCase()}`;
    if (seenSetKeys.has(setKey)) {
      throw new ApiError(400, `Duplicate size set code "${code}"`);
    }
    seenSetKeys.add(setKey);

    const itemMap = new Map<string, number>();
    for (const item of setInput.items) {
      const sizeKey = item.size.trim().toUpperCase();
      const spec = sizeMap.get(sizeKey);
      if (!spec || !spec.isActive) {
        throw new ApiError(
          400,
          `Size "${sizeKey}" in set "${setInput.name}" is not an active size for this product`
        );
      }
      if (!Number.isInteger(item.qty) || item.qty < 1) {
        throw new ApiError(
          400,
          `Quantity for size "${sizeKey}" in set "${setInput.name}" must be a positive integer`
        );
      }
      itemMap.set(sizeKey, (itemMap.get(sizeKey) ?? 0) + item.qty);
    }

    if (itemMap.size === 0) {
      throw new ApiError(
        400,
        `Size set "${setInput.name}" must include at least one size`
      );
    }

    const items: Array<{ size: string; qty: number }> = [];
    let totalShirtsPerSet = 0;
    const rateItems: Array<{ wholesaleRatePaise: number; qty: number }> = [];

    for (const [size, qty] of itemMap.entries()) {
      const spec = sizeMap.get(size)!;
      items.push({ size, qty });
      totalShirtsPerSet += qty;
      rateItems.push({ wholesaleRatePaise: spec.wholesaleRatePaise, qty });
    }

    const computedSetPricePaise = calculateSizeSetRatePaise(rateItems);
    const normalizedDiscount = normalizeSizeSetDiscount({
      calculatedSetPricePaise: computedSetPricePaise,
      discountType: setInput.discountType,
      discountValue: setInput.discountValue,
    });
    const pricing = calculateSizeSetPricingPaise({
      items: rateItems,
      ...normalizedDiscount,
    });

    const isDefault = Boolean(setInput.isDefault) && !defaultFound;
    if (isDefault) defaultFound = true;

    return {
      ...(setInput._id ? { _id: setInput._id } : {}),
      name: setInput.name.trim(),
      code,
      ...(resolvedColor ? { color: resolvedColor } : {}),
      items,
      totalShirtsPerSet,
      computedSetPricePaise: pricing.calculatedSetPricePaise,
      discountType: normalizedDiscount.discountType,
      discountPaise: normalizedDiscount.discountPaise,
      discountPercentBps: normalizedDiscount.discountPercentBps,
      discountAmountPaise: pricing.discountAmountPaise,
      finalSetPricePaise: pricing.finalSetPricePaise,
      isDefault,
      isActive: setInput.isActive ?? true,
    };
  });
}

export interface FabricPurchaseLineCalcInput {
  quantity: number;
  ratePerUnitPaise: number;
  gstRate: number;
  isInterState: boolean;
}

export function calculateFabricPurchaseLinePaise(
  input: FabricPurchaseLineCalcInput
) {
  if (
    !Number.isInteger(input.ratePerUnitPaise) ||
    input.ratePerUnitPaise < 0
  ) {
    throw new ApiError(
      400,
      "ratePerUnitPaise must be a non-negative integer (in paise)"
    );
  }
  const taxableAmountPaise = Math.round(input.quantity * input.ratePerUnitPaise);
  const gstTotalPaise = Math.round((taxableAmountPaise * input.gstRate) / 100);
  const cgstAmountPaise = input.isInterState
    ? 0
    : Math.floor(gstTotalPaise / 2);
  const sgstAmountPaise = input.isInterState
    ? 0
    : gstTotalPaise - cgstAmountPaise;
  const igstAmountPaise = input.isInterState ? gstTotalPaise : 0;
  const lineTotalPaise =
    taxableAmountPaise + cgstAmountPaise + sgstAmountPaise + igstAmountPaise;

  return {
    taxableAmountPaise,
    cgstAmountPaise,
    sgstAmountPaise,
    igstAmountPaise,
    lineTotalPaise,
  };
}

export function calculateFabricPurchaseTotalsPaise(
  lines: Array<{
    taxableAmountPaise: number;
    cgstAmountPaise: number;
    sgstAmountPaise: number;
    igstAmountPaise: number;
    lineTotalPaise: number;
  }>
) {
  const subtotalTaxablePaise = lines.reduce(
    (acc, l) => acc + l.taxableAmountPaise,
    0
  );
  const totalGstPaise = lines.reduce(
    (acc, l) => acc + l.cgstAmountPaise + l.sgstAmountPaise + l.igstAmountPaise,
    0
  );
  const exactTotalPaise = subtotalTaxablePaise + totalGstPaise;
  const { roundedPaise: grandTotalPaise, roundOffPaise } =
    roundRupeePaise(exactTotalPaise);

  return {
    subtotalTaxablePaise,
    totalGstPaise,
    roundOffPaise,
    grandTotalPaise,
  };
}

export interface FabricPurchaseSummaryInputItem {
  quantity: number;
  ratePerUnitPaise: number;
  gstRate: number;
}

export interface ComputedFabricPurchaseLine {
  grossAmountPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  igstAmountPaise: number;
  lineTotalPaise: number;
  allocatedOtherChargesPaise: number;
  landedCostTotalPaise: number;
  landedUnitCostPaise: number;
}

export interface ComputedFabricPurchaseSummary {
  itemsGrossPaise: number;
  discountPaise: number;
  subtotalTaxablePaise: number;
  totalGstPaise: number;
  otherChargesPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  lines: ComputedFabricPurchaseLine[];
}

export function calculateFabricPurchaseSummaryPaise(params: {
  items: FabricPurchaseSummaryInputItem[];
  discountPaise?: number;
  otherChargesPaise?: number;
  isInterState: boolean;
}): ComputedFabricPurchaseSummary {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new ApiError(400, "Add at least one fabric/material item");
  }

  const discountPaise = Math.trunc(params.discountPaise ?? 0);
  const otherChargesPaise = Math.trunc(params.otherChargesPaise ?? 0);
  if (!Number.isInteger(discountPaise) || discountPaise < 0) {
    throw new ApiError(400, "Discount cannot be negative");
  }
  if (!Number.isInteger(otherChargesPaise) || otherChargesPaise < 0) {
    throw new ApiError(400, "Other purchase charges cannot be negative");
  }

  const grossAmounts = params.items.map((item) => {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new ApiError(400, "Quantity must be greater than zero");
    }
    if (!Number.isInteger(item.ratePerUnitPaise) || item.ratePerUnitPaise < 0) {
      throw new ApiError(400, "Rate per unit must be non-negative");
    }
    return Math.round(item.quantity * item.ratePerUnitPaise);
  });

  const itemsGrossPaise = grossAmounts.reduce((sum, v) => sum + v, 0);
  if (discountPaise > itemsGrossPaise) {
    throw new ApiError(
      400,
      "Purchase discount cannot exceed total item gross value"
    );
  }

  // Proportionally distribute discount across lines so sum matches discountPaise exactly
  const lineDiscounts = new Array<number>(params.items.length).fill(0);
  if (discountPaise > 0 && itemsGrossPaise > 0) {
    let remainingDiscount = discountPaise;
    let lastNonZeroIdx = -1;
    grossAmounts.forEach((g, idx) => {
      if (g > 0) lastNonZeroIdx = idx;
    });

    grossAmounts.forEach((gross, idx) => {
      if (gross <= 0) return;
      if (idx === lastNonZeroIdx) {
        const share = Math.min(gross, remainingDiscount);
        lineDiscounts[idx] = share;
        remainingDiscount -= share;
      } else {
        const share = Math.min(
          gross,
          Math.floor((discountPaise * gross) / itemsGrossPaise)
        );
        lineDiscounts[idx] = share;
        remainingDiscount -= share;
      }
    });

    if (remainingDiscount > 0) {
      for (let i = grossAmounts.length - 1; i >= 0 && remainingDiscount > 0; i--) {
        const headroom = grossAmounts[i] - lineDiscounts[i];
        if (headroom > 0) {
          const take = Math.min(headroom, remainingDiscount);
          lineDiscounts[i] += take;
          remainingDiscount -= take;
        }
      }
    }
  }

  const taxableAmounts = grossAmounts.map((g, i) => g - lineDiscounts[i]);
  const subtotalTaxablePaise = taxableAmounts.reduce((s, v) => s + v, 0);

  // Proportionally distribute other charges across lines for net landed cost valuation
  const totalQty = params.items.reduce((s, it) => s + it.quantity, 0);
  const chargeWeightBase =
    subtotalTaxablePaise > 0 ? subtotalTaxablePaise : totalQty;
  const allocatedCharges = new Array<number>(params.items.length).fill(0);
  if (otherChargesPaise > 0 && params.items.length > 0) {
    let remainingCharge = otherChargesPaise;
    for (let i = 0; i < params.items.length; i++) {
      if (i === params.items.length - 1) {
        allocatedCharges[i] = remainingCharge;
      } else {
        const weight =
          subtotalTaxablePaise > 0
            ? taxableAmounts[i]
            : params.items[i].quantity;
        const share =
          chargeWeightBase > 0
            ? Math.round((otherChargesPaise * weight) / chargeWeightBase)
            : 0;
        const bounded = Math.min(share, remainingCharge);
        allocatedCharges[i] = bounded;
        remainingCharge -= bounded;
      }
    }
  }

  const lines: ComputedFabricPurchaseLine[] = params.items.map((item, idx) => {
    const grossAmountPaise = grossAmounts[idx];
    const lineDiscountPaise = lineDiscounts[idx];
    const taxableAmountPaise = taxableAmounts[idx];
    const gstTotalPaise = Math.round((taxableAmountPaise * item.gstRate) / 100);
    const cgstAmountPaise = params.isInterState
      ? 0
      : Math.floor(gstTotalPaise / 2);
    const sgstAmountPaise = params.isInterState
      ? 0
      : gstTotalPaise - cgstAmountPaise;
    const igstAmountPaise = params.isInterState ? gstTotalPaise : 0;
    const lineTotalPaise = taxableAmountPaise + gstTotalPaise;
    const allocatedOtherChargesPaise = allocatedCharges[idx];
    const landedCostTotalPaise =
      taxableAmountPaise + allocatedOtherChargesPaise;
    const landedUnitCostPaise = Math.round(
      landedCostTotalPaise / item.quantity
    );

    return {
      grossAmountPaise,
      discountPaise: lineDiscountPaise,
      taxableAmountPaise,
      cgstAmountPaise,
      sgstAmountPaise,
      igstAmountPaise,
      lineTotalPaise,
      allocatedOtherChargesPaise,
      landedCostTotalPaise,
      landedUnitCostPaise,
    };
  });

  const totalGstPaise = lines.reduce(
    (acc, l) => acc + l.cgstAmountPaise + l.sgstAmountPaise + l.igstAmountPaise,
    0
  );
  const exactTotalPaise =
    subtotalTaxablePaise + totalGstPaise + otherChargesPaise;
  const { roundedPaise: grandTotalPaise, roundOffPaise } =
    roundRupeePaise(exactTotalPaise);

  return {
    itemsGrossPaise,
    discountPaise,
    subtotalTaxablePaise,
    totalGstPaise,
    otherChargesPaise,
    roundOffPaise,
    grandTotalPaise,
    lines,
  };
}

export type ProductionAllocationMethod =
  | "EQUAL_PER_GOOD_SHIRT"
  | "SIZE_WEIGHTED";

export interface ProductionBatchLineInput {
  productVariantId: string;
  size: string;
  acceptedQty: number;
  rejectedQty: number;
  weightFactor?: number; // Future size-wise weighting (e.g. S=0.9, L=1.0, XXL=1.15)
}

export interface CalculateProductionBatchCostInput {
  items: ProductionBatchLineInput[];
  unallocatedFabricPoolPaise: number;
  unallocatedAccessoriesPoolPaise: number;
  remainingPlannedPieces: number;
  isClosingBatch: boolean;
  receiptAccessoriesCostPaise?: number;
  stitchingCostPaise: number;
  packagingCostPaise?: number;
  transportCostPaise?: number;
  otherFinishingCostPaise?: number;
  allocationMethod?: ProductionAllocationMethod;
}

export interface ComputedProductionCostLine {
  productVariantId: string;
  size: string;
  acceptedQty: number;
  rejectedQty: number;
  fabricCostPerPiecePaise: number;
  stitchingRatePerPiecePaise: number;
  overheadCostPerPiecePaise: number;
  unitCostPaise: number;
  lineTotalCostPaise: number;
}

export interface ComputedProductionBatchCostResult {
  totalAcceptedPieces: number;
  totalRejectedPieces: number;
  allocationMethod: ProductionAllocationMethod;
  fabricConsumedCostPaise: number;
  batchAccessoriesAllocatedPaise: number;
  totalAccessoriesCostPaise: number;
  stitchingCostPaise: number;
  packagingCostPaise: number;
  transportCostPaise: number;
  otherFinishingCostPaise: number;
  totalBatchCostPaise: number;
  allocatedCostPerGoodShirtPaise: number;
  lines: ComputedProductionCostLine[];
}

export function calculateProductionBatchCostPaise(
  input: CalculateProductionBatchCostInput
): ComputedProductionBatchCostResult {
  const method: ProductionAllocationMethod =
    input.allocationMethod ?? "EQUAL_PER_GOOD_SHIRT";

  const totalAcceptedPieces = input.items.reduce(
    (sum, item) => sum + item.acceptedQty,
    0
  );
  const totalRejectedPieces = input.items.reduce(
    (sum, item) => sum + item.rejectedQty,
    0
  );

  if (totalAcceptedPieces + totalRejectedPieces <= 0) {
    throw new ApiError(
      400,
      "Production receipt must include at least one good or defective shirt"
    );
  }

  const unallocFabric = Math.max(0, Math.trunc(input.unallocatedFabricPoolPaise));
  const unallocAcc = Math.max(
    0,
    Math.trunc(input.unallocatedAccessoriesPoolPaise)
  );
  const receiptAcc = Math.max(
    0,
    Math.trunc(input.receiptAccessoriesCostPaise ?? 0)
  );
  const stitchingCostPaise = Math.max(0, Math.trunc(input.stitchingCostPaise));
  const packagingCostPaise = Math.max(
    0,
    Math.trunc(input.packagingCostPaise ?? 0)
  );
  const transportCostPaise = Math.max(
    0,
    Math.trunc(input.transportCostPaise ?? 0)
  );
  const otherFinishingCostPaise = Math.max(
    0,
    Math.trunc(input.otherFinishingCostPaise ?? 0)
  );

  let fabricConsumedCostPaise = 0;
  let batchAccessoriesAllocatedPaise = 0;

  if (input.isClosingBatch) {
    // Closing receipt absorbs 100% of remaining net material consumed (after unused returns)
    fabricConsumedCostPaise = unallocFabric;
    batchAccessoriesAllocatedPaise = unallocAcc;
  } else if (totalAcceptedPieces > 0) {
    const denom = Math.max(totalAcceptedPieces, input.remainingPlannedPieces);
    fabricConsumedCostPaise = Math.min(
      unallocFabric,
      Math.round((unallocFabric * totalAcceptedPieces) / denom)
    );
    batchAccessoriesAllocatedPaise = Math.min(
      unallocAcc,
      Math.round((unallocAcc * totalAcceptedPieces) / denom)
    );
  }

  const totalAccessoriesCostPaise =
    batchAccessoriesAllocatedPaise + receiptAcc;
  const totalOverheadsPaise =
    packagingCostPaise + transportCostPaise + otherFinishingCostPaise;
  const totalBatchCostPaise =
    fabricConsumedCostPaise +
    totalAccessoriesCostPaise +
    stitchingCostPaise +
    totalOverheadsPaise;

  const allocatedCostPerGoodShirtPaise =
    totalAcceptedPieces > 0
      ? Math.round(totalBatchCostPaise / totalAcceptedPieces)
      : 0;

  const avgFabricPlusAccPerPiece =
    totalAcceptedPieces > 0
      ? Math.round(
          (fabricConsumedCostPaise + totalAccessoriesCostPaise) /
            totalAcceptedPieces
        )
      : 0;
  const avgStitchPerPiece =
    totalAcceptedPieces > 0
      ? Math.round(stitchingCostPaise / totalAcceptedPieces)
      : 0;
  const avgOverheadPerPiece =
    totalAcceptedPieces > 0
      ? Math.round(totalOverheadsPaise / totalAcceptedPieces)
      : 0;

  // Transparent allocation across accepted lines (equal per accepted piece initially;
  // sizeWeights hooks ready for future size-wise fabric consumption coefficients)
  const totalWeight =
    method === "SIZE_WEIGHTED"
      ? input.items.reduce(
          (sum, it) => sum + it.acceptedQty * Math.max(0.01, it.weightFactor ?? 1),
          0
        )
      : totalAcceptedPieces;

  const lines: ComputedProductionCostLine[] = input.items.map((item) => {
    if (item.acceptedQty <= 0) {
      return {
        productVariantId: item.productVariantId,
        size: item.size,
        acceptedQty: 0,
        rejectedQty: item.rejectedQty,
        fabricCostPerPiecePaise: 0,
        stitchingRatePerPiecePaise: 0,
        overheadCostPerPiecePaise: 0,
        unitCostPaise: 0,
        lineTotalCostPaise: 0,
      };
    }

    if (method === "SIZE_WEIGHTED" && totalWeight > 0) {
      const weight = Math.max(0.01, item.weightFactor ?? 1);
      const lineShare = (item.acceptedQty * weight) / totalWeight;
      const lineTotalCostPaise = Math.round(totalBatchCostPaise * lineShare);
      const unitCostPaise = Math.round(lineTotalCostPaise / item.acceptedQty);
      const fabricCostPerPiecePaise = Math.round(
        ((fabricConsumedCostPaise + totalAccessoriesCostPaise) * lineShare) /
          item.acceptedQty
      );
      return {
        productVariantId: item.productVariantId,
        size: item.size,
        acceptedQty: item.acceptedQty,
        rejectedQty: item.rejectedQty,
        fabricCostPerPiecePaise,
        stitchingRatePerPiecePaise: avgStitchPerPiece,
        overheadCostPerPiecePaise: avgOverheadPerPiece,
        unitCostPaise,
        lineTotalCostPaise,
      };
    }

    return {
      productVariantId: item.productVariantId,
      size: item.size,
      acceptedQty: item.acceptedQty,
      rejectedQty: item.rejectedQty,
      fabricCostPerPiecePaise: avgFabricPlusAccPerPiece,
      stitchingRatePerPiecePaise: avgStitchPerPiece,
      overheadCostPerPiecePaise: avgOverheadPerPiece,
      unitCostPaise: allocatedCostPerGoodShirtPaise,
      lineTotalCostPaise: allocatedCostPerGoodShirtPaise * item.acceptedQty,
    };
  });

  return {
    totalAcceptedPieces,
    totalRejectedPieces,
    allocationMethod: method,
    fabricConsumedCostPaise,
    batchAccessoriesAllocatedPaise,
    totalAccessoriesCostPaise,
    stitchingCostPaise,
    packagingCostPaise,
    transportCostPaise,
    otherFinishingCostPaise,
    totalBatchCostPaise,
    allocatedCostPerGoodShirtPaise,
    lines,
  };
}

export interface ColourVariantStockInput {
  productVariantId: string;
  size: string;
  currentStock: number;
  isVariantActive?: boolean;
}

export interface ColourSizeSetCompositionInput {
  _id: string;
  setName: string;
  setCode: string;
  isDefault: boolean;
  items: Array<{ productVariantId?: string; size: string; qty: number }>;
}

export interface SizeSetAvailabilityRow {
  size: string;
  requiredPerSet: number;
  currentStock: number;
  setsPossibleForSize: number;
  reservedInSetsQty: number;
  looseQty: number;
}

export interface ColourSizeSetBreakdownResult {
  _id: string;
  setName: string;
  setCode: string;
  isDefault: boolean;
  totalShirtsPerSet: number;
  availableCompleteSets: number;
  limitingSize: string | null;
  setPiecesTotal: number;
  loosePieces: number;
  sizeBreakdown: SizeSetAvailabilityRow[];
}

export function calculateColourSetInventoryBreakdown(params: {
  variants: ColourVariantStockInput[];
  sizeSets: ColourSizeSetCompositionInput[];
}): {
  totalSellablePieces: number;
  primarySet: ColourSizeSetBreakdownResult | null;
  completeSetsAvailable: number;
  loosePieces: number;
  limitingSize: string | null;
  looseByVariantId: Record<string, number>;
  setBreakdowns: ColourSizeSetBreakdownResult[];
} {
  const totalSellablePieces = params.variants.reduce(
    (sum, v) => sum + Math.max(0, Math.trunc(v.currentStock)),
    0
  );

  const variantById = new Map(
    params.variants.map((v) => [v.productVariantId, v])
  );
  const variantBySize = new Map(
    params.variants.map((v) => [v.size.trim().toUpperCase(), v])
  );

  const setBreakdowns: ColourSizeSetBreakdownResult[] = params.sizeSets.map(
    (setDef) => {
      const calcInputs = setDef.items.map((item) => {
        const matchedVariant =
          (item.productVariantId
            ? variantById.get(item.productVariantId)
            : undefined) ?? variantBySize.get(item.size.trim().toUpperCase());
        return {
          variant: matchedVariant,
          size: item.size.trim().toUpperCase(),
          qty: Math.max(1, Math.trunc(item.qty)),
          currentStock: matchedVariant
            ? Math.max(0, Math.trunc(matchedVariant.currentStock))
            : 0,
          isVariantActive: matchedVariant
            ? matchedVariant.isVariantActive !== false
            : false,
        };
      });

      const { availableCompleteSets, limitingSize } =
        calculateAvailableCompleteSets(
          calcInputs.map((c) => ({
            size: c.size,
            qty: c.qty,
            currentStock: c.currentStock,
            isVariantActive: c.isVariantActive,
          }))
        );

      const totalShirtsPerSet = calcInputs.reduce((s, c) => s + c.qty, 0);
      const setPiecesTotal = availableCompleteSets * totalShirtsPerSet;
      const loosePieces = Math.max(0, totalSellablePieces - setPiecesTotal);

      const sizeBreakdown: SizeSetAvailabilityRow[] = calcInputs.map((c) => {
        const setsPossibleForSize =
          c.isVariantActive === false ? 0 : Math.floor(c.currentStock / c.qty);
        const reservedInSetsQty = availableCompleteSets * c.qty;
        return {
          size: c.size,
          requiredPerSet: c.qty,
          currentStock: c.currentStock,
          setsPossibleForSize,
          reservedInSetsQty,
          looseQty: Math.max(0, c.currentStock - reservedInSetsQty),
        };
      });

      return {
        _id: setDef._id,
        setName: setDef.setName,
        setCode: setDef.setCode,
        isDefault: setDef.isDefault,
        totalShirtsPerSet,
        availableCompleteSets,
        limitingSize,
        setPiecesTotal,
        loosePieces,
        sizeBreakdown,
      };
    }
  );

  const primarySet =
    setBreakdowns.find((s) => s.isDefault) ?? setBreakdowns[0] ?? null;

  const looseByVariantId: Record<string, number> = {};
  for (const v of params.variants) {
    looseByVariantId[v.productVariantId] = Math.max(
      0,
      Math.trunc(v.currentStock)
    );
  }
  if (primarySet) {
    const reservedBySize = new Map(
      primarySet.sizeBreakdown.map((r) => [r.size, r.reservedInSetsQty])
    );
    for (const v of params.variants) {
      const reserved = reservedBySize.get(v.size.trim().toUpperCase()) ?? 0;
      looseByVariantId[v.productVariantId] = Math.max(
        0,
        Math.trunc(v.currentStock) - reserved
      );
    }
  }

  return {
    totalSellablePieces,
    primarySet,
    completeSetsAvailable: primarySet ? primarySet.availableCompleteSets : 0,
    loosePieces: primarySet ? primarySet.loosePieces : totalSellablePieces,
    limitingSize: primarySet ? primarySet.limitingSize : null,
    looseByVariantId,
    setBreakdowns,
  };
}

export type BillingDiscountType = "NONE" | "FIXED" | "PERCENT";

export interface WholesaleInvoiceSetBreakdownInput {
  productVariantId: string;
  sku: string;
  size: string;
  qtyPerSet: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
}

export interface WholesaleInvoiceSetLineInput {
  sizeSetId: string;
  setCode: string;
  setName: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  setCount: number;
  setRatePaise: number;
  gstRate: number;
  discountType?: BillingDiscountType;
  discountValue?: number;
  variantBreakdown: WholesaleInvoiceSetBreakdownInput[];
}

export interface WholesaleInvoiceLooseLineInput {
  productVariantId: string;
  productStyleId: string;
  sku: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
  gstRate: number;
  discountType?: BillingDiscountType;
  discountValue?: number;
}

export interface ComputedWholesaleSetLine {
  sizeSetId: string;
  setCode: string;
  setName: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  setCount: number;
  piecesPerSet: number;
  totalPieces: number;
  setRatePaise: number;
  grossAmountPaise: number;
  lineDiscountPaise: number;
  apportionedBillDiscountPaise: number;
  discountPaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  variantBreakdown: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    qtyPerSet: number;
    totalQty: number;
    ratePerPiecePaise: number;
    costPerPiecePaise: number;
  }>;
}

export interface ComputedWholesaleLooseLine {
  productVariantId: string;
  productStyleId: string;
  sku: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
  grossAmountPaise: number;
  lineDiscountPaise: number;
  apportionedBillDiscountPaise: number;
  discountPaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface ComputedWholesaleInvoiceResult {
  totalSetCount: number;
  totalPieces: number;
  grossAmountPaise: number;
  lineDiscountTotalPaise: number;
  billDiscountPaise: number;
  discountPaise: number;
  subtotalTaxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  exactTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  totalCogsPaise: number;
  sizeSetLines: ComputedWholesaleSetLine[];
  looseLines: ComputedWholesaleLooseLine[];
}

function computeLineDiscountPaise(params: {
  grossPaise: number;
  discountType?: BillingDiscountType;
  discountValue?: number;
  label: string;
}): number {
  const type = params.discountType ?? "NONE";
  const raw = Number(params.discountValue ?? 0);
  if (!Number.isFinite(raw) || raw < 0) {
    throw new ApiError(400, `Discount cannot be negative for ${params.label}`);
  }
  if (type === "NONE" || raw === 0) return 0;

  if (type === "FIXED") {
    const fixed = rupeesToPaise(raw);
    if (fixed > params.grossPaise) {
      throw new ApiError(
        400,
        `Discount cannot exceed line gross amount for ${params.label}`
      );
    }
    return fixed;
  }

  if (raw > 100) {
    throw new ApiError(
      400,
      `Percentage discount cannot exceed 100% for ${params.label}`
    );
  }
  return Math.min(params.grossPaise, Math.round((params.grossPaise * raw) / 100));
}

export function calculateWholesaleInvoicePaise(params: {
  gstEnabled: boolean;
  taxMode: "EXCLUSIVE" | "INCLUSIVE";
  roundOffEnabled: boolean;
  isInterState: boolean;
  sizeSetLines: WholesaleInvoiceSetLineInput[];
  looseLines: WholesaleInvoiceLooseLineInput[];
  billDiscountType?: BillingDiscountType;
  billDiscountValue?: number;
}): ComputedWholesaleInvoiceResult {
  if (params.sizeSetLines.length === 0 && params.looseLines.length === 0) {
    throw new ApiError(
      400,
      "Add at least one complete size set or loose shirt item to bill"
    );
  }

  type RawEntry =
    | {
        kind: "SET";
        input: WholesaleInvoiceSetLineInput;
        piecesPerSet: number;
        totalPieces: number;
        grossAmountPaise: number;
        lineDiscountPaise: number;
        netBeforeBillDiscount: number;
        cogsPaise: number;
      }
    | {
        kind: "LOOSE";
        input: WholesaleInvoiceLooseLineInput;
        grossAmountPaise: number;
        lineDiscountPaise: number;
        netBeforeBillDiscount: number;
        cogsPaise: number;
      };

  const entries: RawEntry[] = [];

  for (const s of params.sizeSetLines) {
    const setCount = Math.trunc(s.setCount);
    if (!Number.isInteger(setCount) || setCount < 1) {
      throw new ApiError(400, `Invalid set count for ${s.productName}`);
    }
    if (!Number.isInteger(s.setRatePaise) || s.setRatePaise < 0) {
      throw new ApiError(400, `Invalid set rate for ${s.setName}`);
    }
    const piecesPerSet = s.variantBreakdown.reduce(
      (sum, item) => sum + Math.max(1, Math.trunc(item.qtyPerSet)),
      0
    );
    const totalPieces = piecesPerSet * setCount;
    const grossAmountPaise = s.setRatePaise * setCount;
    const lineDiscountPaise = computeLineDiscountPaise({
      grossPaise: grossAmountPaise,
      discountType: s.discountType,
      discountValue: s.discountValue,
      label: `${s.productName} (${s.color} • ${s.setName})`,
    });
    const cogsPaise = s.variantBreakdown.reduce(
      (sum, item) =>
        sum + item.qtyPerSet * setCount * Math.max(0, item.costPerPiecePaise),
      0
    );
    entries.push({
      kind: "SET",
      input: s,
      piecesPerSet,
      totalPieces,
      grossAmountPaise,
      lineDiscountPaise,
      netBeforeBillDiscount: grossAmountPaise - lineDiscountPaise,
      cogsPaise,
    });
  }

  for (const l of params.looseLines) {
    const quantity = Math.trunc(l.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new ApiError(400, `Invalid quantity for ${l.sku}`);
    }
    if (!Number.isInteger(l.ratePerPiecePaise) || l.ratePerPiecePaise < 0) {
      throw new ApiError(400, `Invalid wholesale rate for ${l.sku}`);
    }
    const grossAmountPaise = l.ratePerPiecePaise * quantity;
    const lineDiscountPaise = computeLineDiscountPaise({
      grossPaise: grossAmountPaise,
      discountType: l.discountType,
      discountValue: l.discountValue,
      label: `${l.productName} (${l.color} ${l.size})`,
    });
    entries.push({
      kind: "LOOSE",
      input: l,
      grossAmountPaise,
      lineDiscountPaise,
      netBeforeBillDiscount: grossAmountPaise - lineDiscountPaise,
      cogsPaise: quantity * Math.max(0, l.costPerPiecePaise),
    });
  }

  const totalNetBeforeBillDiscount = entries.reduce(
    (sum, e) => sum + e.netBeforeBillDiscount,
    0
  );

  const billDiscountPaise = computeLineDiscountPaise({
    grossPaise: totalNetBeforeBillDiscount,
    discountType: params.billDiscountType,
    discountValue: params.billDiscountValue,
    label: "overall bill",
  });

  // Proportionally apportion overall bill discount across lines
  const apportionedDiscounts = new Array<number>(entries.length).fill(0);
  if (billDiscountPaise > 0 && totalNetBeforeBillDiscount > 0) {
    let remaining = billDiscountPaise;
    let lastPositiveIdx = -1;
    entries.forEach((e, idx) => {
      if (e.netBeforeBillDiscount > 0) lastPositiveIdx = idx;
    });
    entries.forEach((e, idx) => {
      if (e.netBeforeBillDiscount <= 0) return;
      if (idx === lastPositiveIdx) {
        const share = Math.min(e.netBeforeBillDiscount, remaining);
        apportionedDiscounts[idx] = share;
        remaining -= share;
      } else {
        const share = Math.min(
          e.netBeforeBillDiscount,
          Math.floor(
            (billDiscountPaise * e.netBeforeBillDiscount) /
              totalNetBeforeBillDiscount
          )
        );
        apportionedDiscounts[idx] = share;
        remaining -= share;
      }
    });
  }

  const sizeSetLines: ComputedWholesaleSetLine[] = [];
  const looseLines: ComputedWholesaleLooseLine[] = [];

  let totalSetCount = 0;
  let totalPieces = 0;
  let grossAmountPaise = 0;
  let lineDiscountTotalPaise = 0;
  let subtotalTaxablePaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let exactTotalPaise = 0;
  let totalCogsPaise = 0;

  entries.forEach((entry, idx) => {
    const apportioned = apportionedDiscounts[idx] ?? 0;
    const netAmountPaise = Math.max(0, entry.netBeforeBillDiscount - apportioned);
    const totalLineDiscount = entry.lineDiscountPaise + apportioned;
    const effectiveGstRate = params.gstEnabled ? entry.input.gstRate : 0;

    let taxableAmountPaise = netAmountPaise;
    let gstPaise = 0;

    if (effectiveGstRate > 0) {
      if (params.taxMode === "EXCLUSIVE") {
        taxableAmountPaise = netAmountPaise;
        gstPaise = Math.round((taxableAmountPaise * effectiveGstRate) / 100);
      } else {
        taxableAmountPaise = Math.round(
          (netAmountPaise * 100) / (100 + effectiveGstRate)
        );
        gstPaise = Math.max(0, netAmountPaise - taxableAmountPaise);
      }
    }

    const lineCgst = params.isInterState ? 0 : Math.floor(gstPaise / 2);
    const lineSgst = params.isInterState ? 0 : gstPaise - lineCgst;
    const lineIgst = params.isInterState ? gstPaise : 0;
    const lineTotalPaise = taxableAmountPaise + lineCgst + lineSgst + lineIgst;

    grossAmountPaise += entry.grossAmountPaise;
    lineDiscountTotalPaise += entry.lineDiscountPaise;
    subtotalTaxablePaise += taxableAmountPaise;
    cgstPaise += lineCgst;
    sgstPaise += lineSgst;
    igstPaise += lineIgst;
    exactTotalPaise += lineTotalPaise;
    totalCogsPaise += entry.cogsPaise;

    if (entry.kind === "SET") {
      const s = entry.input;
      totalSetCount += s.setCount;
      totalPieces += entry.totalPieces;
      sizeSetLines.push({
        sizeSetId: s.sizeSetId,
        setCode: s.setCode,
        setName: s.setName,
        productStyleId: s.productStyleId,
        styleCode: s.styleCode,
        productName: s.productName,
        color: s.color,
        setCount: s.setCount,
        piecesPerSet: entry.piecesPerSet,
        totalPieces: entry.totalPieces,
        setRatePaise: s.setRatePaise,
        grossAmountPaise: entry.grossAmountPaise,
        lineDiscountPaise: entry.lineDiscountPaise,
        apportionedBillDiscountPaise: apportioned,
        discountPaise: totalLineDiscount,
        gstRate: effectiveGstRate,
        taxableAmountPaise,
        cgstPaise: lineCgst,
        sgstPaise: lineSgst,
        igstPaise: lineIgst,
        lineTotalPaise,
        variantBreakdown: s.variantBreakdown.map((vb) => ({
          productVariantId: vb.productVariantId,
          sku: vb.sku,
          size: vb.size,
          qtyPerSet: vb.qtyPerSet,
          totalQty: vb.qtyPerSet * s.setCount,
          ratePerPiecePaise: vb.ratePerPiecePaise,
          costPerPiecePaise: Math.max(0, vb.costPerPiecePaise),
        })),
      });
    } else {
      const l = entry.input;
      totalPieces += l.quantity;
      looseLines.push({
        productVariantId: l.productVariantId,
        productStyleId: l.productStyleId,
        sku: l.sku,
        styleCode: l.styleCode,
        productName: l.productName,
        color: l.color,
        size: l.size,
        quantity: l.quantity,
        ratePerPiecePaise: l.ratePerPiecePaise,
        costPerPiecePaise: Math.max(0, l.costPerPiecePaise),
        grossAmountPaise: entry.grossAmountPaise,
        lineDiscountPaise: entry.lineDiscountPaise,
        apportionedBillDiscountPaise: apportioned,
        discountPaise: totalLineDiscount,
        gstRate: effectiveGstRate,
        taxableAmountPaise,
        cgstPaise: lineCgst,
        sgstPaise: lineSgst,
        igstPaise: lineIgst,
        lineTotalPaise,
      });
    }
  });

  const totalGstPaise = cgstPaise + sgstPaise + igstPaise;
  const { roundedPaise, roundOffPaise } = params.roundOffEnabled
    ? roundRupeePaise(exactTotalPaise)
    : { roundedPaise: exactTotalPaise, roundOffPaise: 0 };

  return {
    totalSetCount,
    totalPieces,
    grossAmountPaise,
    lineDiscountTotalPaise,
    billDiscountPaise,
    discountPaise: lineDiscountTotalPaise + billDiscountPaise,
    subtotalTaxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalGstPaise,
    exactTotalPaise,
    roundOffPaise,
    grandTotalPaise: roundedPaise,
    totalCogsPaise,
    sizeSetLines,
    looseLines,
  };
}

export interface PrintableSetLineLike {
  sizeSetId: string;
  setCode: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  category?: string;
  hsnCode?: string;
  color: string;
  setName: string;
  setCount: number;
  piecesPerSet: number;
  totalPieces: number;
  setRatePaise: number;
  grossAmountPaise: number;
  lineDiscountPaise?: number;
  discountPaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  variantBreakdown: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    qtyPerSet: number;
    totalQty: number;
    ratePerPiecePaise: number;
    costPerPiecePaise?: number;
  }>;
}

/**
 * Consolidates colour-specific set lines into colour-free print rows grouped by
 * (style, category, setName, unitRate, setRate, gstRate), summing qty & discounts
 * so small rounding differences in fixed-discount proration never split rows.
 */
export function mergePrintSetLines<T extends PrintableSetLineLike>(
  lines: readonly T[]
): Array<T & { category: string; unitRatesPaise: number[] }> {
  type Merged = T & { category: string; unitRatesPaise: number[] };
  const byKey = new Map<string, Merged>();

  for (const line of lines) {
    const unitRatesPaise = Array.from(
      new Set(
        (line.variantBreakdown ?? [])
          .map((vb) => vb.ratePerPiecePaise)
          .filter((r) => Number.isFinite(r))
      )
    ).sort((a, b) => a - b);

    const unitKey =
      unitRatesPaise.length === 0
        ? String(Math.round(line.setRatePaise / Math.max(1, line.piecesPerSet)))
        : unitRatesPaise.length === 1
          ? String(unitRatesPaise[0])
          : `${unitRatesPaise[0]}-${unitRatesPaise[unitRatesPaise.length - 1]}`;

    const categoryLabel = line.category?.trim() || "Shirts";
    const key = `${line.productStyleId}::${categoryLabel.toLowerCase()}::${line.setName.trim().toLowerCase()}::${unitKey}::${line.setRatePaise}::${line.gstRate}`;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...line,
        category: categoryLabel,
        color: "",
        variantBreakdown: (line.variantBreakdown ?? []).map((vb) => ({ ...vb })),
        unitRatesPaise,
      });
    } else {
      existing.setCount += line.setCount;
      existing.totalPieces += line.totalPieces;
      existing.grossAmountPaise += line.grossAmountPaise;
      if (
        existing.lineDiscountPaise !== undefined ||
        line.lineDiscountPaise !== undefined
      ) {
        existing.lineDiscountPaise =
          (existing.lineDiscountPaise ?? 0) + (line.lineDiscountPaise ?? 0);
      }
      existing.discountPaise += line.discountPaise;
      existing.taxableAmountPaise += line.taxableAmountPaise;
      existing.cgstPaise += line.cgstPaise;
      existing.sgstPaise += line.sgstPaise;
      existing.igstPaise += line.igstPaise;
      existing.lineTotalPaise += line.lineTotalPaise;
      for (const vb of line.variantBreakdown ?? []) {
        const match = existing.variantBreakdown.find(
          (e) => e.size.toUpperCase() === vb.size.toUpperCase()
        );
        if (match) {
          match.totalQty += vb.totalQty;
        } else {
          existing.variantBreakdown.push({ ...vb });
        }
      }
    }
  }

  return Array.from(byKey.values());
}

export function normalizePhoneForMatch(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}
