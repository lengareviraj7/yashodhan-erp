import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/api-utils";
import { dbConnect } from "@/lib/db";
import {
  calculateAvailableCompleteSets,
  calculateSizeSetPricingPaise,
  calculateSizeSetRatePaise,
  compareShirtSizes,
  normalizeSizeSetDiscount,
} from "@/lib/domain/product-pricing";
import { ProductStyle, type ProductStyleStatus } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { ShopSettings } from "@/models/ShopSettings";
import { SizeSet, type SizeSetDiscountType } from "@/models/SizeSet";
import type { HydratedSizeSetItemDTO } from "@/services/product.service";

export interface StandaloneSizeSetDTO {
  _id: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  fabricType: string;
  productStatus: ProductStyleStatus;
  referenceImageUrl: string;
  color: string;
  name: string;
  code: string;
  items: HydratedSizeSetItemDTO[];
  totalShirtsPerSet: number;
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
  updatedAt: string;
}

export interface UpsertStandaloneSizeSetInput {
  productStyleId: string;
  color: string;
  name: string;
  code: string;
  items: Array<{ size: string; qty: number }>;
  discountType?: SizeSetDiscountType;
  discountValue?: number;
  isDefault?: boolean;
  isActive?: boolean;
}

function mapStandaloneDto(
  ss: {
    _id: Types.ObjectId;
    productStyleId: Types.ObjectId;
    color: string;
    setName: string;
    setCode?: string;
    items: Array<{ productVariantId: Types.ObjectId; size: string; qty: number }>;
    totalShirtsPerSet: number;
    discountType?: SizeSetDiscountType;
    discountPaise?: number;
    discountPercentBps?: number;
    isDefault: boolean;
    isActive: boolean;
    updatedAt: Date;
  },
  style: {
    styleCode: string;
    name: string;
    fabricType: string;
    status: ProductStyleStatus;
    referenceImageUrl: string;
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
  preferredSizeOrder?: readonly string[]
): StandaloneSizeSetDTO {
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

  const availability =
    style.status === "ACTIVE" && ss.isActive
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
    productStyleId: ss.productStyleId.toString(),
    styleCode: style.styleCode,
    productName: style.name,
    fabricType: style.fabricType,
    productStatus: style.status,
    referenceImageUrl: style.referenceImageUrl,
    color: ss.color,
    name: ss.setName,
    code: ss.setCode || ss.setName.toUpperCase().replace(/\s+/g, "-"),
    items,
    totalShirtsPerSet: ss.totalShirtsPerSet,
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
    updatedAt: ss.updatedAt.toISOString(),
  };
}

export async function hydrateSizeSets(
  filter: Record<string, unknown> = {}
): Promise<StandaloneSizeSetDTO[]> {
  await dbConnect();
  const sets = await SizeSet.find({ isDeleted: false, ...filter })
    .sort({ updatedAt: -1, setName: 1 })
    .lean();

  if (sets.length === 0) return [];

  const styleIds = Array.from(
    new Set(sets.map((s) => s.productStyleId.toString()))
  ).map((id) => new Types.ObjectId(id));

  const variantIds = Array.from(
    new Set(sets.flatMap((s) => s.items.map((it) => it.productVariantId.toString())))
  ).map((id) => new Types.ObjectId(id));

  const [styles, variants, settingsDoc] = await Promise.all([
    ProductStyle.find({ _id: { $in: styleIds }, isDeleted: false })
      .select("styleCode name fabricType status referenceImageUrl")
      .lean(),
    ProductVariant.find({ _id: { $in: variantIds }, isDeleted: false })
      .select("sku wholesaleRatePaise currentStock isActive")
      .lean(),
    ShopSettings.findOne({ key: "DEFAULT" }).select("defaultSizes").lean(),
  ]);
  const preferredSizes = settingsDoc?.defaultSizes;

  const styleMap = new Map(styles.map((s) => [s._id.toString(), s]));
  const variantMap = new Map(variants.map((v) => [v._id.toString(), v]));

  const dtos: StandaloneSizeSetDTO[] = [];
  for (const ss of sets) {
    const style = styleMap.get(ss.productStyleId.toString());
    if (!style) continue;
    dtos.push(mapStandaloneDto(ss, style, variantMap, preferredSizes));
  }
  return dtos;
}

export async function hydrateSingleSizeSet(
  setId: Types.ObjectId,
  session?: ClientSession
): Promise<StandaloneSizeSetDTO> {
  const ssQuery = SizeSet.findOne({ _id: setId, isDeleted: false });
  if (session) ssQuery.session(session);
  const ss = await ssQuery.lean();
  if (!ss) {
    throw new ApiError(404, "Size set not found");
  }

  const styleQuery = ProductStyle.findOne({
    _id: ss.productStyleId,
    isDeleted: false,
  }).select("styleCode name fabricType status referenceImageUrl");
  if (session) styleQuery.session(session);
  const style = await styleQuery.lean();
  if (!style) {
    throw new ApiError(404, "Parent product style not found");
  }

  const varIds = ss.items.map((it) => it.productVariantId);
  const varQuery = ProductVariant.find({
    _id: { $in: varIds },
    isDeleted: false,
  }).select("sku wholesaleRatePaise currentStock isActive");
  if (session) varQuery.session(session);
  const settingsQuery = ShopSettings.findOne({ key: "DEFAULT" }).select("defaultSizes");
  if (session) settingsQuery.session(session);
  const [variants, settingsDoc] = await Promise.all([
    varQuery.lean(),
    settingsQuery.lean(),
  ]);
  const variantMap = new Map(variants.map((v) => [v._id.toString(), v]));

  return mapStandaloneDto(ss, style, variantMap, settingsDoc?.defaultSizes);
}

export async function upsertStandaloneSizeSet(params: {
  setId?: string;
  input: UpsertStandaloneSizeSetInput;
  actorId: Types.ObjectId;
  session: ClientSession;
}): Promise<StandaloneSizeSetDTO> {
  const { setId, input, actorId, session } = params;

  const styleDoc = await ProductStyle.findOne({
    _id: input.productStyleId,
    isDeleted: false,
  })
    .session(session)
    .lean();
  if (!styleDoc) {
    throw new ApiError(404, "Selected product style was not found");
  }

  const allStyleVariants = await ProductVariant.find({
    productStyleId: styleDoc._id,
    isDeleted: false,
    isActive: true,
  })
    .session(session)
    .lean();

  const reqColor = input.color.trim();
  const colorVariants = allStyleVariants.filter(
    (v) => v.color.toLowerCase() === reqColor.toLowerCase()
  );
  if (colorVariants.length === 0) {
    throw new ApiError(
      400,
      `Colour "${reqColor}" has no active variants for ${styleDoc.styleCode}`
    );
  }
  const canonicalColor = colorVariants[0].color;

  const variantBySize = new Map(
    colorVariants.map((v) => [v.size.toUpperCase(), v])
  );

  const seenSizes = new Set<string>();
  const resolvedItems: Array<{
    productVariantId: Types.ObjectId;
    size: string;
    qty: number;
    wholesaleRatePaise: number;
  }> = [];

  for (const item of input.items) {
    const sizeKey = item.size.trim().toUpperCase();
    if (seenSizes.has(sizeKey)) {
      throw new ApiError(400, `Duplicate size "${sizeKey}" inside size set`);
    }
    seenSizes.add(sizeKey);

    const variant = variantBySize.get(sizeKey);
    if (!variant) {
      throw new ApiError(
        400,
        `Size "${sizeKey}" is not an active variant for ${styleDoc.styleCode} (${canonicalColor})`
      );
    }

    resolvedItems.push({
      productVariantId: variant._id,
      size: sizeKey,
      qty: Math.trunc(item.qty),
      wholesaleRatePaise: variant.wholesaleRatePaise,
    });
  }

  const setName = input.name.trim();
  const setCode = input.code.trim().toUpperCase();

  // Check duplicate setName on same (productStyleId, color)
  const existingSetsForColor = await SizeSet.find({
    productStyleId: styleDoc._id,
    color: canonicalColor,
    isDeleted: false,
    ...(setId ? { _id: { $ne: new Types.ObjectId(setId) } } : {}),
  })
    .select("_id setName setCode")
    .session(session)
    .lean();

  for (const es of existingSetsForColor) {
    if (es.setName.toLowerCase() === setName.toLowerCase()) {
      throw new ApiError(
        409,
        `Size Set "${setName}" already exists for ${styleDoc.styleCode} (${canonicalColor})`
      );
    }
    if (es.setCode && es.setCode.toUpperCase() === setCode) {
      throw new ApiError(
        409,
        `Size Set code "${setCode}" already exists for ${styleDoc.styleCode} (${canonicalColor})`
      );
    }
  }

  const calculatedSetPricePaise = calculateSizeSetRatePaise(
    resolvedItems.map((it) => ({
      wholesaleRatePaise: it.wholesaleRatePaise,
      qty: it.qty,
    }))
  );
  const discountNorm = normalizeSizeSetDiscount({
    calculatedSetPricePaise,
    discountType: input.discountType,
    discountValue: input.discountValue,
  });

  if (input.isDefault) {
    await SizeSet.updateMany(
      {
        productStyleId: styleDoc._id,
        color: canonicalColor,
        isDeleted: false,
        ...(setId ? { _id: { $ne: new Types.ObjectId(setId) } } : {}),
      },
      { $set: { isDefault: false } },
      { session }
    );
  }

  const totalShirtsPerSet = resolvedItems.reduce((sum, it) => sum + it.qty, 0);
  const persistItems = resolvedItems.map((it) => ({
    productVariantId: it.productVariantId,
    size: it.size,
    qty: it.qty,
  }));

  let docId: Types.ObjectId;
  if (setId) {
    const existingSet = await SizeSet.findOne({
      _id: setId,
      isDeleted: false,
    }).session(session);
    if (!existingSet) {
      throw new ApiError(404, "Size set not found");
    }
    existingSet.productStyleId = styleDoc._id;
    existingSet.color = canonicalColor;
    existingSet.setName = setName;
    existingSet.setCode = setCode;
    existingSet.items = persistItems;
    existingSet.totalShirtsPerSet = totalShirtsPerSet;
    existingSet.discountType = discountNorm.discountType;
    existingSet.discountPaise = discountNorm.discountPaise;
    existingSet.discountPercentBps = discountNorm.discountPercentBps;
    existingSet.isDefault = input.isDefault ?? false;
    existingSet.isActive = input.isActive ?? true;
    existingSet.updatedBy = actorId;
    await existingSet.save({ session });
    docId = existingSet._id;
  } else {
    const [created] = await SizeSet.create(
      [
        {
          productStyleId: styleDoc._id,
          color: canonicalColor,
          setName,
          setCode,
          items: persistItems,
          totalShirtsPerSet,
          discountType: discountNorm.discountType,
          discountPaise: discountNorm.discountPaise,
          discountPercentBps: discountNorm.discountPercentBps,
          isDefault: input.isDefault ?? false,
          isActive: input.isActive ?? true,
          createdBy: actorId,
        },
      ],
      { session }
    );
    docId = created._id;
  }

  return hydrateSingleSizeSet(docId, session);
}
