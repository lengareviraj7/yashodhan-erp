import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/api-utils";
import { dbConnect } from "@/lib/db";
import { formatPaiseINR, rupeesToPaise } from "@/lib/format";
import {
  ProductStyle,
  type ProductStyleStatus,
  type ShirtFitType,
  type ShirtSleeveType,
} from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { ShopSettings } from "@/models/ShopSettings";
import { SizeSet, type SizeSetDiscountType } from "@/models/SizeSet";
import { StockMovement } from "@/models/StockMovement";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";
import { User } from "@/models/User";
import {
  buildVariantSku,
  calculateAvailableCompleteSets,
  calculateSizeSetPricingPaise,
  compareShirtSizes,
  computeProductSizeSets,
  normalizeAndValidateProductSizes,
  suggestShortVariantSku,
  type ComputedSizeSpec,
  type ProductVariantInput,
  type SizeSetInput,
  type SizeSpecInput,
} from "@/lib/domain/product-pricing";

export interface HydratedVariantDTO {
  _id: string;
  sku: string;
  color: string;
  size: string;
  wholesaleRatePaise: number;
  mrpPaise: number;
  costPricePaise?: number;
  currentStock: number;
  defectiveStock: number;
  minStockLevel: number;
  isActive: boolean;
}

export interface HydratedSizeSummaryDTO {
  size: string;
  wholesaleRatePaise: number;
  mrpPaise: number;
  costPricePaise?: number;
  minStockLevel: number;
  totalStock: number;
  isActive: boolean;
}

export interface HydratedSizeSetItemDTO {
  productVariantId: string;
  sku: string;
  size: string;
  qty: number;
  wholesaleRatePaise: number;
  lineTotalPaise: number;
  currentStock: number;
}

export interface HydratedSizeSetDTO {
  _id: string;
  name: string;
  code: string;
  color: string;
  items: HydratedSizeSetItemDTO[];
  totalShirtsPerSet: number;
  computedSetPricePaise: number;
  calculatedSetPricePaise: number;
  discountType: SizeSetDiscountType;
  discountPaise: number;
  discountPercentBps: number;
  discountAmountPaise: number;
  finalSetPricePaise: number;
  availableCompleteSets: number;
  limitingSize: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface HydratedProductDTO {
  _id: string;
  styleCode: string;
  name: string;
  category: string;
  fabricType: string;
  fabricDescription: string;
  referenceImageUrl: string;
  sleeveType: ShirtSleeveType;
  fitType: ShirtFitType;
  hsnCode: string;
  gstRate: number;
  status: ProductStyleStatus;
  isActive: boolean;
  colors: string[];
  sizes: HydratedSizeSummaryDTO[];
  variants: HydratedVariantDTO[];
  sizeSets: HydratedSizeSetDTO[];
  totalStockPieces: number;
  availableCompleteSets: number;
}

export function normalizeSleeveType(raw: string): ShirtSleeveType {
  const clean = (raw ?? "").trim();
  if (!clean) return "FULL_SLEEVE";
  if (clean === "Half Sleeve" || clean.toUpperCase() === "HALF_SLEEVE") {
    return "HALF_SLEEVE";
  }
  if (clean === "Full Sleeve" || clean.toUpperCase() === "FULL_SLEEVE") {
    return "FULL_SLEEVE";
  }
  return clean.slice(0, 60);
}

export function normalizeFitType(raw: string): ShirtFitType {
  const clean = (raw ?? "").trim();
  if (!clean) return "REGULAR_FIT";
  if (clean === "Slim Fit" || clean.toUpperCase() === "SLIM_FIT") return "SLIM_FIT";
  if (clean === "Tailored Fit" || clean.toUpperCase() === "TAILORED_FIT") {
    return "TAILORED_FIT";
  }
  if (clean === "Regular Fit" || clean.toUpperCase() === "REGULAR_FIT") {
    return "REGULAR_FIT";
  }
  return clean.slice(0, 60);
}

export interface UpsertNormalizedProductInput {
  styleCode: string;
  name: string;
  category?: string;
  fabricType?: string;
  fabricDescription?: string;
  referenceImageUrl?: string;
  sleeveType?: string;
  fitType?: string;
  hsnCode?: string;
  gstRate?: number;
  colors: string[];
  sizes?: SizeSpecInput[];
  variants?: ProductVariantInput[];
  sizeSets?: SizeSetInput[];
  status?: ProductStyleStatus;
  isActive?: boolean;
}

function hydrateSizeSetRecord(
  ss: {
    _id: Types.ObjectId;
    setName: string;
    setCode?: string;
    color: string;
    items: Array<{ productVariantId: Types.ObjectId; size: string; qty: number }>;
    totalShirtsPerSet: number;
    discountType?: SizeSetDiscountType;
    discountPaise?: number;
    discountPercentBps?: number;
    isDefault: boolean;
    isActive: boolean;
  },
  variantById: Map<
    string,
    {
      sku: string;
      wholesaleRatePaise: number;
      currentStock: number;
      isActive: boolean;
    }
  >,
  styleIsActive: boolean,
  preferredSizeOrder?: readonly string[]
): HydratedSizeSetDTO {
  const items: HydratedSizeSetItemDTO[] = [...ss.items]
    .sort((a, b) => compareShirtSizes(a.size, b.size, preferredSizeOrder))
    .map((it) => {
      const variant = variantById.get(it.productVariantId.toString());
      const wholesaleRatePaise = variant?.wholesaleRatePaise ?? 0;
      return {
        productVariantId: it.productVariantId.toString(),
        sku: variant?.sku ?? it.size,
        size: it.size,
        qty: it.qty,
        wholesaleRatePaise,
        lineTotalPaise: wholesaleRatePaise * it.qty,
        currentStock: variant?.currentStock ?? 0,
      };
    });

  const pricing = calculateSizeSetPricingPaise({
    items: items.map((it) => ({
      wholesaleRatePaise: it.wholesaleRatePaise,
      qty: it.qty,
    })),
    discountType: ss.discountType ?? "NONE",
    discountPaise: ss.discountPaise ?? 0,
    discountPercentBps: ss.discountPercentBps ?? 0,
  });

  const availability = styleIsActive && ss.isActive
    ? calculateAvailableCompleteSets(
        ss.items.map((it) => {
          const variant = variantById.get(it.productVariantId.toString());
          return {
            size: it.size,
            qty: it.qty,
            currentStock: variant?.currentStock ?? 0,
            isVariantActive: Boolean(variant?.isActive),
          };
        })
      )
    : { availableCompleteSets: 0, limitingSize: null };

  return {
    _id: ss._id.toString(),
    name: ss.setName,
    code: ss.setCode || ss.setName.toUpperCase().replace(/\s+/g, "-"),
    color: ss.color,
    items,
    totalShirtsPerSet: ss.totalShirtsPerSet,
    computedSetPricePaise: pricing.calculatedSetPricePaise,
    calculatedSetPricePaise: pricing.calculatedSetPricePaise,
    discountType: ss.discountType ?? "NONE",
    discountPaise: ss.discountPaise ?? 0,
    discountPercentBps: ss.discountPercentBps ?? 0,
    discountAmountPaise: pricing.discountAmountPaise,
    finalSetPricePaise: pricing.finalSetPricePaise,
    availableCompleteSets: availability.availableCompleteSets,
    limitingSize: availability.limitingSize,
    isDefault: ss.isDefault,
    isActive: ss.isActive,
  };
}

function summarizeAvailableCompleteSets(sizeSets: HydratedSizeSetDTO[]): number {
  const byColor = new Map<string, HydratedSizeSetDTO[]>();
  for (const s of sizeSets) {
    if (!s.isActive) continue;
    const key = s.color.trim().toLowerCase();
    const list = byColor.get(key) ?? [];
    list.push(s);
    byColor.set(key, list);
  }

  let total = 0;
  for (const setsForColor of byColor.values()) {
    const preferred =
      setsForColor.find((s) => s.isDefault) ?? setsForColor[0];
    if (preferred) {
      total += preferred.availableCompleteSets;
    }
  }
  return total;
}

export async function hydrateProducts(
  filter: Record<string, unknown> = {}
): Promise<HydratedProductDTO[]> {
  await dbConnect();
  const styles = await ProductStyle.find({ isDeleted: false, ...filter })
    .sort({ styleCode: 1 })
    .lean();

  if (styles.length === 0) return [];

  const styleIds = styles.map((s) => s._id);
  const [variants, sets, settingsDoc] = await Promise.all([
    ProductVariant.find({
      productStyleId: { $in: styleIds },
      isDeleted: false,
    })
      .sort({ color: 1, size: 1 })
      .lean(),
    SizeSet.find({
      productStyleId: { $in: styleIds },
      isDeleted: false,
    })
      .sort({ color: 1, isDefault: -1, setName: 1 })
      .lean(),
    ShopSettings.findOne({ key: "DEFAULT" }).select("defaultSizes").lean(),
  ]);
  const preferredSizes = settingsDoc?.defaultSizes;

  const variantsByStyle = new Map<string, typeof variants>();
  const variantById = new Map<string, (typeof variants)[number]>();
  for (const v of variants) {
    const sid = v.productStyleId.toString();
    const arr = variantsByStyle.get(sid) ?? [];
    arr.push(v);
    variantsByStyle.set(sid, arr);
    variantById.set(v._id.toString(), v);
  }

  const setsByStyle = new Map<string, typeof sets>();
  for (const ss of sets) {
    const sid = ss.productStyleId.toString();
    const arr = setsByStyle.get(sid) ?? [];
    arr.push(ss);
    setsByStyle.set(sid, arr);
  }

  return styles.map((style) => {
    const sid = style._id.toString();
    const styleVariants = variantsByStyle.get(sid) ?? [];
    const styleSets = setsByStyle.get(sid) ?? [];
    const styleIsActive = style.status === "ACTIVE";

    const colorSet = new Set<string>();
    const sizeMap = new Map<string, HydratedSizeSummaryDTO>();
    let totalStockPieces = 0;

    for (const v of styleVariants) {
      if (v.isActive || v.currentStock > 0) {
        colorSet.add(v.color);
      }
      totalStockPieces += v.currentStock;

      const existing = sizeMap.get(v.size);
      if (!existing) {
        sizeMap.set(v.size, {
          size: v.size,
          wholesaleRatePaise: v.wholesaleRatePaise,
          mrpPaise: v.mrpPaise,
          costPricePaise: v.costPricePaise,
          minStockLevel: v.minStockLevel,
          totalStock: v.currentStock,
          isActive: v.isActive,
        });
      } else {
        existing.totalStock += v.currentStock;
        if (v.isActive) existing.isActive = true;
      }
    }

    const hydratedSets: HydratedSizeSetDTO[] = styleSets.map((ss) =>
      hydrateSizeSetRecord(ss, variantById, styleIsActive, preferredSizes)
    );

    const sortedSizes = Array.from(sizeMap.values()).sort((a, b) =>
      compareShirtSizes(a.size, b.size, preferredSizes)
    );
    const sortedVariants = [...styleVariants].sort((a, b) => {
      const colorCmp = a.color.localeCompare(b.color);
      return colorCmp !== 0
        ? colorCmp
        : compareShirtSizes(a.size, b.size, preferredSizes);
    });

    return {
      _id: sid,
      styleCode: style.styleCode,
      name: style.name,
      category: style.category,
      fabricType: style.fabricType,
      fabricDescription: style.description,
      referenceImageUrl: style.referenceImageUrl,
      sleeveType: style.sleeveType,
      fitType: style.fitType,
      hsnCode: style.hsnCode,
      gstRate: style.gstRate,
      status: style.status,
      isActive: styleIsActive,
      colors: Array.from(colorSet),
      sizes: sortedSizes,
      variants: sortedVariants.map((v) => ({
        _id: v._id.toString(),
        sku: v.sku,
        color: v.color,
        size: v.size,
        wholesaleRatePaise: v.wholesaleRatePaise,
        mrpPaise: v.mrpPaise,
        costPricePaise: v.costPricePaise,
        currentStock: v.currentStock,
        defectiveStock: v.defectiveStock ?? 0,
        minStockLevel: v.minStockLevel,
        isActive: v.isActive,
      })),
      sizeSets: hydratedSets,
      totalStockPieces,
      availableCompleteSets: summarizeAvailableCompleteSets(hydratedSets),
    };
  });
}

interface NormalizedVariantRow {
  _id?: string;
  color: string;
  size: string;
  sku: string;
  openingStock?: number;
  adjustedStock?: number;
  currentStockSubmitted?: number;
  costPricePaise: number;
  wholesaleRatePaise: number;
  mrpPaise: number;
  minStockLevel: number;
  isActive: boolean;
}

export async function upsertNormalizedProduct(params: {
  styleId?: string;
  input: UpsertNormalizedProductInput;
  actorId: Types.ObjectId;
  actorUsername?: string;
  actorName?: string;
  actorRole?: string;
  session: ClientSession;
}): Promise<HydratedProductDTO> {
  const { styleId, input, actorId, session } = params;

  let resolvedActorName = params.actorName?.trim();
  let resolvedActorUsername = params.actorUsername?.trim();
  let resolvedActorRole = params.actorRole?.trim();
  if (!resolvedActorName || !resolvedActorUsername || !resolvedActorRole) {
    const actorDoc = await User.findById(actorId)
      .select("username name role")
      .session(session)
      .lean();
    resolvedActorName = resolvedActorName || actorDoc?.name || "ERP Operator";
    resolvedActorUsername =
      resolvedActorUsername || actorDoc?.username || "erp_operator";
    resolvedActorRole = resolvedActorRole || actorDoc?.role || "ADMIN";
  }

  const colorList: string[] = [];
  const colorCanonicalMap = new Map<string, string>();
  for (const rawColor of input.colors) {
    const c = rawColor.trim();
    if (!c) continue;
    const key = c.toLowerCase();
    if (!colorCanonicalMap.has(key)) {
      colorCanonicalMap.set(key, c);
      colorList.push(c);
    }
  }
  if (colorList.length === 0) {
    throw new ApiError(400, "Specify at least one shirt colour");
  }

  const styleCode = input.styleCode.trim().toUpperCase();
  const status: ProductStyleStatus =
    input.status ?? (input.isActive === false ? "INACTIVE" : "ACTIVE");
  const sleeveType = normalizeSleeveType(input.sleeveType ?? "FULL_SLEEVE");
  const fitType = normalizeFitType(input.fitType ?? "REGULAR_FIT");
  const category = input.category?.trim() || "Casual";
  const fabricType =
    input.fabricType?.trim() || input.fabricDescription?.trim() || "Cotton";
  const gstRate = input.gstRate ?? 5;

  // Check styleCode uniqueness proactively for clearer 409 response
  const duplicateStyle = await ProductStyle.findOne({
    styleCode,
    ...(styleId ? { _id: { $ne: new Types.ObjectId(styleId) } } : {}),
  })
    .select("_id styleCode")
    .session(session)
    .lean();
  if (duplicateStyle) {
    throw new ApiError(409, `Style code "${styleCode}" already exists`);
  }

  // Build normalized variant list from either explicit `variants[]` or legacy `colors x sizes[]`
  const desiredVariants: NormalizedVariantRow[] = [];
  const specsByColor = new Map<string, ComputedSizeSpec[]>();

  if (input.variants && input.variants.length > 0) {
    const seenVariantKeys = new Set<string>();
    const seenSkus = new Set<string>();

    for (const v of input.variants) {
      if (v.currentStock !== undefined) {
        throw new ApiError(
          400,
          "Stock cannot be modified directly on product records. Use Opening Stock on new variants, Production Receipts, or Inventory Adjustments."
        );
      }

      const colorKey = v.color.trim().toLowerCase();
      const canonicalColor = colorCanonicalMap.get(colorKey);
      if (!canonicalColor) {
        throw new ApiError(
          400,
          `Variant colour "${v.color}" must be included in product colours`
        );
      }

      const size = v.size.trim().toUpperCase();
      if (!size) {
        throw new ApiError(400, "Variant size cannot be empty");
      }

      const compositeKey = `${colorKey}::${size}`;
      if (seenVariantKeys.has(compositeKey)) {
        throw new ApiError(
          400,
          `Duplicate variant row for ${canonicalColor} size ${size}`
        );
      }
      seenVariantKeys.add(compositeKey);

      const sku = v.sku?.trim()
        ? v.sku.trim().toUpperCase()
        : suggestShortVariantSku(styleCode, canonicalColor, size);

      if (seenSkus.has(sku)) {
        throw new ApiError(
          409,
          `Duplicate SKU "${sku}" is not allowed within product variants`
        );
      }
      seenSkus.add(sku);

      if (!Number.isFinite(v.wholesalePrice) || v.wholesalePrice < 0) {
        throw new ApiError(
          400,
          `Wholesale price for ${sku} cannot be negative`
        );
      }
      if (!Number.isFinite(v.unitCost) || v.unitCost < 0) {
        throw new ApiError(400, `Unit cost for ${sku} cannot be negative`);
      }

      const wholesaleRatePaise = rupeesToPaise(v.wholesalePrice);
      const costPricePaise = rupeesToPaise(v.unitCost);
      const mrpPaise = rupeesToPaise(v.mrp ?? v.wholesalePrice);
      const minStockLevel = Math.max(0, Math.trunc(v.minStockLevel ?? 10));
      const isActive = v.isActive ?? true;

      desiredVariants.push({
        _id: v._id,
        color: canonicalColor,
        size,
        sku,
        openingStock: v.openingStock,
        adjustedStock: v.adjustedStock,
        costPricePaise,
        wholesaleRatePaise,
        mrpPaise,
        minStockLevel,
        isActive,
      });

      const colorSpecs = specsByColor.get(colorKey) ?? [];
      colorSpecs.push({
        size,
        wholesaleRatePaise,
        mrpPaise,
        costPricePaise,
        minStockLevel,
        isActive,
      });
      specsByColor.set(colorKey, colorSpecs);
    }
  } else {
    const normalizedSizes = normalizeAndValidateProductSizes(input.sizes ?? []);
    const seenSkus = new Set<string>();
    for (const color of colorList) {
      const colorKey = color.toLowerCase();
      specsByColor.set(colorKey, normalizedSizes);
      for (const spec of normalizedSizes) {
        const sku = buildVariantSku(styleCode, color, spec.size);
        if (seenSkus.has(sku)) {
          throw new ApiError(409, `Duplicate generated SKU "${sku}"`);
        }
        seenSkus.add(sku);
        desiredVariants.push({
          color,
          size: spec.size,
          sku,
          costPricePaise: spec.costPricePaise,
          wholesaleRatePaise: spec.wholesaleRatePaise,
          mrpPaise: spec.mrpPaise,
          minStockLevel: spec.minStockLevel,
          isActive: spec.isActive,
        });
      }
    }
  }

  let styleDoc;
  if (styleId) {
    styleDoc = await ProductStyle.findOne({
      _id: styleId,
      isDeleted: false,
    }).session(session);
    if (!styleDoc) {
      throw new ApiError(404, "Product style not found");
    }
    styleDoc.styleCode = styleCode;
    styleDoc.name = input.name.trim();
    styleDoc.category = category;
    styleDoc.fabricType = fabricType;
    styleDoc.description = input.fabricDescription ?? "";
    styleDoc.referenceImageUrl = input.referenceImageUrl ?? "";
    styleDoc.sleeveType = sleeveType;
    styleDoc.fitType = fitType;
    styleDoc.hsnCode = input.hsnCode || "6205";
    styleDoc.gstRate = gstRate;
    styleDoc.status = status;
    styleDoc.updatedBy = actorId;
    await styleDoc.save({ session });
  } else {
    const [created] = await ProductStyle.create(
      [
        {
          styleCode,
          name: input.name.trim(),
          category,
          fabricType,
          description: input.fabricDescription ?? "",
          referenceImageUrl: input.referenceImageUrl ?? "",
          sleeveType,
          fitType,
          hsnCode: input.hsnCode || "6205",
          gstRate,
          status,
          createdBy: actorId,
        },
      ],
      { session }
    );
    styleDoc = created;
  }

  // Load existing variants for this style (including soft-deleted for index safety)
  const existingVariants = await ProductVariant.find({
    productStyleId: styleDoc._id,
  }).session(session);

  const existingByKey = new Map<string, (typeof existingVariants)[number]>();
  const existingById = new Map<string, (typeof existingVariants)[number]>();
  for (const ev of existingVariants) {
    existingByKey.set(`${ev.color.toLowerCase()}::${ev.size}`, ev);
    existingById.set(ev._id.toString(), ev);
  }

  // Map each desired row to its target existing variant (if any) BEFORE checking global SKU uniqueness
  const matchedExistingIdByRowIdx = new Map<number, string>();
  for (let i = 0; i < desiredVariants.length; i++) {
    const dv = desiredVariants[i];
    const match =
      (dv._id ? existingById.get(dv._id) : undefined) ??
      existingByKey.get(`${dv.color.toLowerCase()}::${dv.size}`);
    if (match) {
      matchedExistingIdByRowIdx.set(i, match._id.toString());
    }
  }

  // Verify zero duplicate SKUs across all variants in DB
  const candidateSkus = desiredVariants.map((dv) => dv.sku);
  const existingWithSameSkus = await ProductVariant.find({
    sku: { $in: candidateSkus },
  })
    .select("_id sku productStyleId color size")
    .session(session)
    .lean();

  const dbSkuOwner = new Map<string, string>();
  for (const doc of existingWithSameSkus) {
    dbSkuOwner.set(doc.sku.toUpperCase(), doc._id.toString());
  }

  for (let i = 0; i < desiredVariants.length; i++) {
    const dv = desiredVariants[i];
    const ownerId = dbSkuOwner.get(dv.sku);
    const matchedSelfId = matchedExistingIdByRowIdx.get(i);
    if (ownerId && ownerId !== matchedSelfId) {
      throw new ApiError(
        409,
        `SKU "${dv.sku}" already exists and cannot be duplicated`
      );
    }
  }

  const retainedVariantIds = new Set<string>();
  const activeVariantMap = new Map<string, Types.ObjectId>();

  for (let i = 0; i < desiredVariants.length; i++) {
    const dv = desiredVariants[i];
    const key = `${dv.color.toLowerCase()}::${dv.size}`;
    const existing = matchedExistingIdByRowIdx.get(i)
      ? existingById.get(matchedExistingIdByRowIdx.get(i)!)
      : undefined;

    if (existing && !existing.isDeleted) {
      if (dv.openingStock !== undefined) {
        throw new ApiError(
          400,
          `Cannot modify stock for existing SKU ${existing.sku} by editing the product record. Use Inventory Adjustments or Production Receipts.`
        );
      }
      const prevStock = existing.currentStock;
      existing.color = dv.color;
      existing.size = dv.size;
      existing.sku = dv.sku;
      existing.costPricePaise = dv.costPricePaise;
      existing.wholesaleRatePaise = dv.wholesaleRatePaise;
      existing.mrpPaise = dv.mrpPaise;
      existing.minStockLevel = dv.minStockLevel;
      existing.isActive = dv.isActive;
      existing.updatedBy = actorId;

      const requestedStock =
        dv.adjustedStock !== undefined
          ? Math.max(0, Math.trunc(dv.adjustedStock))
          : prevStock;
      const stockDelta = requestedStock - prevStock;
      if (stockDelta !== 0) {
        existing.currentStock = requestedStock;
      }

      await existing.save({ session });
      retainedVariantIds.add(existing._id.toString());
      activeVariantMap.set(key, existing._id);

      if (stockDelta !== 0) {
        const refNo = await getNextSequence("STOCK_ADJUSTMENT", "ADJ", session, 4);
        await StockMovement.create(
          [
            {
              itemType: "FINISHED_GOOD",
              stockBucket: "SELLABLE",
              productStyleId: styleDoc._id,
              productVariantId: existing._id,
              color: existing.color,
              size: existing.size,
              skuLabel: existing.sku,
              movementType: stockDelta > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
              quantityDelta: stockDelta,
              balanceAfter: existing.currentStock,
              unit: "PIECE",
              unitCostPaise: existing.costPricePaise || 0,
              totalValuePaise: stockDelta * (existing.costPricePaise || 0),
              referenceType: "STOCK_ADJUSTMENT",
              referenceNumber: refNo,
              notes: `Stock updated directly from Product Editor (${prevStock} → ${existing.currentStock} pcs)`,
              createdBy: actorId,
              createdByName: resolvedActorName,
            },
          ],
          { session }
        );

        await recordAuditLog(
          {
            actor: {
              id: actorId.toString(),
              username: resolvedActorUsername,
              name: resolvedActorName,
              role: resolvedActorRole,
            },
            action: "FINISHED_GOOD_STOCK_ADJUSTED",
            entityType: "PRODUCT_VARIANT",
            entityId: existing._id.toString(),
            entityLabel: existing.sku,
            summary: `Updated ${existing.sku} (${existing.color} • ${existing.size}) stock in Product Editor from ${prevStock} to ${existing.currentStock} pcs`,
            beforeSnapshot: {
              currentStock: prevStock,
              valuationAtCost: formatPaiseINR(
                prevStock * (existing.costPricePaise || 0)
              ),
            },
            afterSnapshot: {
              currentStock: existing.currentStock,
            },
            metadata: {
              productStyleId: styleDoc._id.toString(),
              source: "PRODUCT_EDITOR",
              quantityDelta: stockDelta,
            },
          },
          session
        );
      }
    } else if (existing && existing.isDeleted) {
      // Previously soft-deleted variant had 0 stock; treat reactivation cleanly
      const openingQty = Math.max(0, Math.trunc(dv.openingStock ?? 0));
      existing.color = dv.color;
      existing.size = dv.size;
      existing.sku = dv.sku;
      existing.costPricePaise = dv.costPricePaise;
      existing.wholesaleRatePaise = dv.wholesaleRatePaise;
      existing.mrpPaise = dv.mrpPaise;
      existing.currentStock = openingQty;
      existing.minStockLevel = dv.minStockLevel;
      existing.isActive = dv.isActive;
      existing.isDeleted = false;
      existing.deletedAt = undefined;
      existing.deletedBy = undefined;
      existing.updatedBy = actorId;
      await existing.save({ session });
      retainedVariantIds.add(existing._id.toString());
      activeVariantMap.set(key, existing._id);

      if (openingQty > 0) {
        await StockMovement.create(
          [
            {
              itemType: "FINISHED_GOOD",
              productStyleId: styleDoc._id,
              productVariantId: existing._id,
              color: existing.color,
              size: existing.size,
              skuLabel: existing.sku,
              movementType: "OPENING_STOCK",
              quantityDelta: openingQty,
              balanceAfter: openingQty,
              unit: "PIECE",
              unitCostPaise: existing.costPricePaise,
              totalValuePaise: existing.costPricePaise * openingQty,
              referenceType: "OPENING_BALANCE",
              referenceId: styleDoc._id,
              referenceNumber: styleDoc.styleCode,
              notes: `Opening stock for reactivated variant ${existing.sku}`,
              createdBy: actorId,
              createdByName: resolvedActorName,
            },
          ],
          { session }
        );
      }
    } else {
      const openingQty = Math.max(0, Math.trunc(dv.openingStock ?? 0));
      const [createdVariant] = await ProductVariant.create(
        [
          {
            productStyleId: styleDoc._id,
            color: dv.color,
            size: dv.size,
            sku: dv.sku,
            costPricePaise: dv.costPricePaise,
            wholesaleRatePaise: dv.wholesaleRatePaise,
            mrpPaise: dv.mrpPaise,
            currentStock: openingQty,
            minStockLevel: dv.minStockLevel,
            isActive: dv.isActive,
            createdBy: actorId,
          },
        ],
        { session }
      );
      retainedVariantIds.add(createdVariant._id.toString());
      activeVariantMap.set(key, createdVariant._id);

      if (openingQty > 0) {
        await StockMovement.create(
          [
            {
              itemType: "FINISHED_GOOD",
              productStyleId: styleDoc._id,
              productVariantId: createdVariant._id,
              color: createdVariant.color,
              size: createdVariant.size,
              skuLabel: createdVariant.sku,
              movementType: "OPENING_STOCK",
              quantityDelta: openingQty,
              balanceAfter: openingQty,
              unit: "PIECE",
              unitCostPaise: createdVariant.costPricePaise,
              totalValuePaise: createdVariant.costPricePaise * openingQty,
              referenceType: "OPENING_BALANCE",
              referenceId: styleDoc._id,
              referenceNumber: styleDoc.styleCode,
              notes: `Opening stock on creation of ${createdVariant.sku}`,
              createdBy: actorId,
              createdByName: resolvedActorName,
            },
          ],
          { session }
        );
      }
    }
  }

  const removedVariantIds: Types.ObjectId[] = [];
  for (const ev of existingVariants) {
    if (!retainedVariantIds.has(ev._id.toString()) && !ev.isDeleted) {
      if (ev.currentStock > 0) {
        throw new ApiError(
          400,
          `Cannot remove ${ev.color} / ${ev.size} (${ev.sku}) because ${ev.currentStock} pieces are in stock`
        );
      }
      ev.isActive = false;
      ev.isDeleted = true;
      ev.deletedAt = new Date();
      ev.deletedBy = actorId;
      ev.updatedBy = actorId;
      await ev.save({ session });
      removedVariantIds.push(ev._id);
    }
  }

  // Reconcile SizeSets ONLY if explicitly passed (when omitted on edit, preserve existing DB SizeSets!)
  if (input.sizeSets !== undefined) {
    const desiredSets: Array<{
      _id?: string;
      color: string;
      setName: string;
      setCode: string;
      items: Array<{ productVariantId: Types.ObjectId; size: string; qty: number }>;
      discountType: SizeSetDiscountType;
      discountPaise: number;
      discountPercentBps: number;
      isDefault: boolean;
      isActive: boolean;
    }> = [];

    // Pre-validate every SizeSet against the actual color's variants
    const seenSetKeys = new Set<string>();
    for (const setInput of input.sizeSets) {
      const targetColors = setInput.color?.trim()
        ? [
            colorCanonicalMap.get(setInput.color.trim().toLowerCase()) ??
              setInput.color.trim(),
          ]
        : colorList;

      for (const color of targetColors) {
        const specsForColor = specsByColor.get(color.toLowerCase());
        if (!specsForColor || specsForColor.length === 0) {
          throw new ApiError(
            400,
            `Color "${color}" in set "${setInput.name}" has no variants configured`
          );
        }

        const [computedSet] = computeProductSizeSets(
          specsForColor,
          [{ ...setInput, color }],
          colorList
        );

        const setKey = `${computedSet.code}::${color.toLowerCase()}`;
        if (seenSetKeys.has(setKey)) {
          throw new ApiError(
            400,
            `Duplicate size set code "${computedSet.code}" for ${color}`
          );
        }
        seenSetKeys.add(setKey);

        const resolvedItems = computedSet.items.map((it) => {
          const variantId = activeVariantMap.get(
            `${color.toLowerCase()}::${it.size}`
          );
          if (!variantId) {
            throw new ApiError(
              400,
              `Variant missing for ${color} size ${it.size}`
            );
          }
          return {
            productVariantId: variantId,
            size: it.size,
            qty: it.qty,
          };
        });

        desiredSets.push({
          ...(setInput.color?.trim() && computedSet._id
            ? { _id: computedSet._id }
            : {}),
          color,
          setName: computedSet.name,
          setCode: computedSet.code,
          items: resolvedItems,
          discountType: computedSet.discountType,
          discountPaise: computedSet.discountPaise,
          discountPercentBps: computedSet.discountPercentBps,
          isDefault: computedSet.isDefault,
          isActive: computedSet.isActive,
        });
      }
    }

    const existingSets = await SizeSet.find({
      productStyleId: styleDoc._id,
      isDeleted: false,
    }).session(session);

    const retainedSetIds = new Set<string>();
    const matchedDesiredIndexes = new Set<number>();

    for (let i = 0; i < desiredSets.length; i++) {
      const ds = desiredSets[i];
      const match = existingSets.find(
        (es) =>
          (ds._id && es._id.toString() === ds._id) ||
          (!retainedSetIds.has(es._id.toString()) &&
            es.color.toLowerCase() === ds.color.toLowerCase() &&
            es.setName.toLowerCase() === ds.setName.toLowerCase())
      );
      if (match) {
        retainedSetIds.add(match._id.toString());
        matchedDesiredIndexes.add(i);
        match.color = ds.color;
        match.setName = ds.setName;
        match.setCode = ds.setCode;
        match.items = ds.items;
        match.discountType = ds.discountType;
        match.discountPaise = ds.discountPaise;
        match.discountPercentBps = ds.discountPercentBps;
        match.isDefault = ds.isDefault;
        match.isActive = ds.isActive;
        match.updatedBy = actorId;
        await match.save({ session });
      }
    }

    for (const es of existingSets) {
      if (!retainedSetIds.has(es._id.toString())) {
        es.isActive = false;
        es.isDeleted = true;
        es.deletedAt = new Date();
        es.deletedBy = actorId;
        es.updatedBy = actorId;
        await es.save({ session });
      }
    }

    for (let i = 0; i < desiredSets.length; i++) {
      if (matchedDesiredIndexes.has(i)) continue;
      const ds = desiredSets[i];
      await SizeSet.create(
        [
          {
            productStyleId: styleDoc._id,
            color: ds.color,
            setName: ds.setName,
            setCode: ds.setCode,
            items: ds.items,
            totalShirtsPerSet: ds.items.reduce((sum, it) => sum + it.qty, 0),
            discountType: ds.discountType,
            discountPaise: ds.discountPaise,
            discountPercentBps: ds.discountPercentBps,
            isDefault: ds.isDefault,
            isActive: ds.isActive,
            createdBy: actorId,
          },
        ],
        { session }
      );
    }
  } else if (removedVariantIds.length > 0) {
    // Check that no existing retained SizeSet depends on a removed variant
    const dependentSet = await SizeSet.findOne({
      productStyleId: styleDoc._id,
      isDeleted: false,
      "items.productVariantId": { $in: removedVariantIds },
    })
      .select("setName color")
      .session(session)
      .lean();
    if (dependentSet) {
      throw new ApiError(
        400,
        `Cannot remove variant size because Size Set "${dependentSet.setName}" (${dependentSet.color}) includes it`
      );
    }
  }

  return hydrateStyleInsideSession(styleDoc._id, session);
}

export async function archiveOrRestoreProduct(params: {
  styleId: string;
  action: "ARCHIVE" | "RESTORE";
  actorId: Types.ObjectId;
  session: ClientSession;
}): Promise<HydratedProductDTO> {
  const { styleId, action, actorId, session } = params;
  const styleDoc = await ProductStyle.findOne({
    _id: styleId,
    isDeleted: false,
  }).session(session);
  if (!styleDoc) {
    throw new ApiError(404, "Product style not found");
  }

  styleDoc.status = action === "ARCHIVE" ? "ARCHIVED" : "ACTIVE";
  styleDoc.updatedBy = actorId;
  await styleDoc.save({ session });

  return hydrateStyleInsideSession(styleDoc._id, session);
}

export async function hydrateStyleInsideSession(
  styleId: Types.ObjectId,
  session: ClientSession
): Promise<HydratedProductDTO> {
  const [style, variants, sets, settingsDoc] = await Promise.all([
    ProductStyle.findById(styleId).session(session).lean(),
    ProductVariant.find({ productStyleId: styleId, isDeleted: false })
      .sort({ color: 1, size: 1 })
      .session(session)
      .lean(),
    SizeSet.find({ productStyleId: styleId, isDeleted: false })
      .sort({ color: 1, isDefault: -1, setName: 1 })
      .session(session)
      .lean(),
    ShopSettings.findOne({ key: "DEFAULT" })
      .select("defaultSizes")
      .session(session)
      .lean(),
  ]);
  const preferredSizes = settingsDoc?.defaultSizes;

  if (!style || style.isDeleted) {
    throw new ApiError(404, "Product style not found");
  }

  const styleIsActive = style.status === "ACTIVE";
  const variantById = new Map<string, (typeof variants)[number]>();
  const colorSet = new Set<string>();
  const sizeMap = new Map<string, HydratedSizeSummaryDTO>();
  let totalStockPieces = 0;

  for (const v of variants) {
    variantById.set(v._id.toString(), v);
    if (v.isActive || v.currentStock > 0) {
      colorSet.add(v.color);
    }
    totalStockPieces += v.currentStock;

    const existing = sizeMap.get(v.size);
    if (!existing) {
      sizeMap.set(v.size, {
        size: v.size,
        wholesaleRatePaise: v.wholesaleRatePaise,
        mrpPaise: v.mrpPaise,
        costPricePaise: v.costPricePaise,
        minStockLevel: v.minStockLevel,
        totalStock: v.currentStock,
        isActive: v.isActive,
      });
    } else {
      existing.totalStock += v.currentStock;
      if (v.isActive) existing.isActive = true;
    }
  }

  const hydratedSets: HydratedSizeSetDTO[] = sets.map((ss) =>
    hydrateSizeSetRecord(ss, variantById, styleIsActive, preferredSizes)
  );
  const sortedSizes = Array.from(sizeMap.values()).sort((a, b) =>
    compareShirtSizes(a.size, b.size, preferredSizes)
  );
  const sortedVariants = [...variants].sort((a, b) => {
    const colorCmp = a.color.localeCompare(b.color);
    return colorCmp !== 0
      ? colorCmp
      : compareShirtSizes(a.size, b.size, preferredSizes);
  });

  return {
    _id: style._id.toString(),
    styleCode: style.styleCode,
    name: style.name,
    category: style.category,
    fabricType: style.fabricType,
    fabricDescription: style.description,
    referenceImageUrl: style.referenceImageUrl,
    sleeveType: style.sleeveType,
    fitType: style.fitType,
    hsnCode: style.hsnCode,
    gstRate: style.gstRate,
    status: style.status,
    isActive: styleIsActive,
    colors: Array.from(colorSet),
    sizes: sortedSizes,
    variants: sortedVariants.map((v) => ({
      _id: v._id.toString(),
      sku: v.sku,
      color: v.color,
      size: v.size,
      wholesaleRatePaise: v.wholesaleRatePaise,
      mrpPaise: v.mrpPaise,
      costPricePaise: v.costPricePaise,
      currentStock: v.currentStock,
      defectiveStock: v.defectiveStock ?? 0,
      minStockLevel: v.minStockLevel,
      isActive: v.isActive,
    })),
    sizeSets: hydratedSets,
    totalStockPieces,
    availableCompleteSets: summarizeAvailableCompleteSets(hydratedSets),
  };
}
