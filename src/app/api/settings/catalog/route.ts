import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requireAuth, requirePermission } from "@/lib/auth-guards";
import {
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  mergeDistinctStrings,
  mergeNamedCodeOptions,
  normalizeNamedOptionList,
  normalizeSizeConfiguration,
  normalizeStringOptionList,
} from "@/lib/domain/settings-defaults";
import { namedCodeOptionSchema, sizeCatalogItemSchema } from "@/lib/validation/phase1";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { RawMaterial } from "@/models/RawMaterial";
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { recordAuditLog } from "@/models/AuditLog";

const updateCatalogOptionsSchema = z.object({
  defaultSizes: z.array(z.string().trim().toUpperCase().min(1).max(16)).min(1).max(25).optional(),
  sizeCatalog: z.array(sizeCatalogItemSchema).min(1).max(30).optional(),
  productCategories: z.array(z.string().trim().min(1).max(60)).min(1).max(60).optional(),
  fabricTypes: z.array(z.string().trim().min(1).max(80)).min(1).max(60).optional(),
  colorCatalog: z.array(z.string().trim().min(1).max(50)).min(1).max(80).optional(),
  sleeveTypes: z.array(namedCodeOptionSchema).min(1).max(30).optional(),
  fitTypes: z.array(namedCodeOptionSchema).min(1).max(30).optional(),
});

export async function GET() {
  try {
    await requireAuth();
    await dbConnect();

    const [
      settings,
      styleCategories,
      styleFabrics,
      styleSleeves,
      styleFits,
      variantColors,
      variantSizes,
      rawFabrics,
      rawColors,
    ] = await Promise.all([
      getShopSettings(),
      ProductStyle.distinct("category", { isDeleted: false }),
      ProductStyle.distinct("fabricType", { isDeleted: false }),
      ProductStyle.distinct("sleeveType", { isDeleted: false }),
      ProductStyle.distinct("fitType", { isDeleted: false }),
      ProductVariant.distinct("color", { isDeleted: false }),
      ProductVariant.distinct("size", { isDeleted: false }),
      RawMaterial.distinct("fabricType", { isDeleted: false }),
      RawMaterial.distinct("color", { isDeleted: false }),
    ]);

    return NextResponse.json(
      {
        defaultSizes: settings.defaultSizes,
        sizeCatalog: settings.sizeCatalog,
        productCategories: settings.productCategories,
        fabricTypes: settings.fabricTypes,
        colorCatalog: settings.colorCatalog,
        sleeveTypes: settings.sleeveTypes,
        fitTypes: settings.fitTypes,
        mergedCategories: mergeDistinctStrings(
          settings.productCategories,
          styleCategories.map(String)
        ),
        mergedFabrics: mergeDistinctStrings(
          settings.fabricTypes,
          styleFabrics.map(String),
          rawFabrics.map(String)
        ),
        mergedColors: mergeDistinctStrings(
          settings.colorCatalog,
          variantColors.map(String),
          rawColors.map(String)
        ),
        mergedSizes: mergeDistinctStrings(
          settings.defaultSizes,
          settings.sizeCatalog.map((s) => s.code),
          variantSizes.map(String)
        ),
        mergedSleeveTypes: mergeNamedCodeOptions(
          settings.sleeveTypes,
          styleSleeves.map(String),
          DEFAULT_SLEEVE_TYPES
        ),
        mergedFitTypes: mergeNamedCodeOptions(
          settings.fitTypes,
          styleFits.map(String),
          DEFAULT_FIT_TYPES
        ),
        taxCategories: settings.taxCategories,
        defaultGstRate: settings.defaultGstRate,
        lowStockThreshold: settings.lowStockThreshold,
        rawMaterialLowStockThreshold: settings.rawMaterialLowStockThreshold,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("settings:edit");
    const body = await parseBody(request, updateCatalogOptionsSchema);

    const updated = await withTransaction(async (session) => {
      const existing = await ShopSettings.findOne({ key: "DEFAULT" })
        .session(session)
        .lean();

      const updateFields: Record<string, unknown> = {
        updatedBy: new Types.ObjectId(actor.id),
      };

      if (body.sizeCatalog || body.defaultSizes) {
        const normalizedSizes = normalizeSizeConfiguration({
          existingCatalog: existing?.sizeCatalog,
          incomingCatalog: body.sizeCatalog,
          incomingDefaultSizes: body.defaultSizes,
        });
        updateFields.defaultSizes = normalizedSizes.defaultSizes;
        updateFields.sizeCatalog = normalizedSizes.sizeCatalog;
      }
      if (body.productCategories) {
        updateFields.productCategories = normalizeStringOptionList(
          body.productCategories,
          DEFAULT_PRODUCT_CATEGORIES
        );
      }
      if (body.fabricTypes) {
        updateFields.fabricTypes = normalizeStringOptionList(
          body.fabricTypes,
          DEFAULT_FABRIC_TYPES
        );
      }
      if (body.colorCatalog) {
        updateFields.colorCatalog = normalizeStringOptionList(
          body.colorCatalog,
          DEFAULT_COLOR_CATALOG
        );
      }
      if (body.sleeveTypes) {
        updateFields.sleeveTypes = normalizeNamedOptionList(
          body.sleeveTypes,
          DEFAULT_SLEEVE_TYPES
        );
      }
      if (body.fitTypes) {
        updateFields.fitTypes = normalizeNamedOptionList(
          body.fitTypes,
          DEFAULT_FIT_TYPES
        );
      }

      const doc = await ShopSettings.findOneAndUpdate(
        { key: "DEFAULT" },
        { $set: updateFields },
        { upsert: true, returnDocument: "after", session }
      ).lean();

      await recordAuditLog(
        {
          actor,
          action: "CATALOG_OPTIONS_UPDATED",
          entityType: "SHOP_SETTINGS",
          entityId: "DEFAULT",
          entityLabel: "Catalog Master Options",
          summary: `${actor.name} updated dynamic catalog options (categories, fabrics, colours, sleeves, fits, sizes)`,
          metadata: {
            keysUpdated: Object.keys(updateFields),
          },
        },
        session
      );

      return doc;
    });

    const refreshed = updated ?? (await getShopSettings());

    return NextResponse.json(
      {
        defaultSizes: refreshed.defaultSizes,
        sizeCatalog: refreshed.sizeCatalog,
        productCategories: refreshed.productCategories,
        fabricTypes: refreshed.fabricTypes,
        colorCatalog: refreshed.colorCatalog,
        sleeveTypes: refreshed.sleeveTypes,
        fitTypes: refreshed.fitTypes,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
