import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { companySettingsSchema } from "@/lib/validation/phase1";
import {
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  normalizeNamedOptionList,
  normalizeSizeConfiguration,
  normalizeStringOptionList,
  normalizeTaxCategories,
} from "@/lib/domain/settings-defaults";
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { recordAuditLog } from "@/models/AuditLog";
import {
  DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
  DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
} from "@/lib/whatsapp/messages";
import { DEFAULT_PUBLIC_LINK_EXPIRY_DAYS } from "@/lib/whatsapp/tokens";

export async function GET() {
  try {
    await requirePermission("settings:view");
    const settings = await getShopSettings();
    return NextResponse.json(
      { settings },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requirePermission("settings:edit");
    const input = await parseBody(request, companySettingsSchema);

    const updated = await withTransaction(async (session) => {
      const existing = await ShopSettings.findOne({ key: "DEFAULT" })
        .session(session)
        .lean();

      const { sizeCatalog, defaultSizes } = normalizeSizeConfiguration({
        existingCatalog: existing?.sizeCatalog,
        incomingCatalog: input.sizeCatalog,
        incomingDefaultSizes: input.defaultSizes,
      });

      const resolvedCategoriesInput =
        input.taxCategories && input.taxCategories.length > 0
          ? input.taxCategories
          : existing?.taxCategories;

      const { taxCategories } = normalizeTaxCategories(
        resolvedCategoriesInput,
        input.defaultGstRate
      );

      const productCategories = normalizeStringOptionList(
        input.productCategories ?? existing?.productCategories,
        DEFAULT_PRODUCT_CATEGORIES
      );
      const fabricTypes = normalizeStringOptionList(
        input.fabricTypes ?? existing?.fabricTypes,
        DEFAULT_FABRIC_TYPES
      );
      const colorCatalog = normalizeStringOptionList(
        input.colorCatalog ?? existing?.colorCatalog,
        DEFAULT_COLOR_CATALOG
      );
      const sleeveTypes = normalizeNamedOptionList(
        input.sleeveTypes ?? existing?.sleeveTypes,
        DEFAULT_SLEEVE_TYPES
      );
      const fitTypes = normalizeNamedOptionList(
        input.fitTypes ?? existing?.fitTypes,
        DEFAULT_FIT_TYPES
      );
      const whatsappSettings = {
        invoiceTemplate:
          input.whatsappSettings?.invoiceTemplate?.trim() ||
          existing?.whatsappSettings?.invoiceTemplate?.trim() ||
          DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
        reminderTemplate:
          input.whatsappSettings?.reminderTemplate?.trim() ||
          existing?.whatsappSettings?.reminderTemplate?.trim() ||
          DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
        publicLinkExpiryDays: Math.min(
          365,
          Math.max(
            1,
            Math.round(
              input.whatsappSettings?.publicLinkExpiryDays ??
                existing?.whatsappSettings?.publicLinkExpiryDays ??
                DEFAULT_PUBLIC_LINK_EXPIRY_DAYS
            )
          )
        ),
      };

      const doc = await ShopSettings.findOneAndUpdate(
        { key: "DEFAULT" },
        {
          $set: {
            ...input,
            defaultSizes,
            sizeCatalog,
            taxCategories,
            productCategories,
            fabricTypes,
            colorCatalog,
            sleeveTypes,
            fitTypes,
            whatsappSettings,
            key: "DEFAULT",
            updatedBy: actor.id,
          },
        },
        { upsert: true, returnDocument: "after", session }
      ).lean();

      await recordAuditLog(
        {
          actor,
          action: "SETTINGS_UPDATED",
          entityType: "SHOP_SETTINGS",
          entityId: "DEFAULT",
          entityLabel: input.companyName,
          summary: `${actor.name} updated shop settings (${input.companyName})`,
          metadata: {
            invoicePrefix: input.invoicePrefix,
            gstin: input.gstin,
            gstEnabled: input.gstEnabled,
            defaultGstRate: input.defaultGstRate,
            defaultSizes,
            dateFormat: input.dateFormat,
            timeZone: input.timeZone,
            defaultPaymentMethod: input.defaultPaymentMethod,
          },
        },
        session
      );

      return doc;
    });

    return NextResponse.json(
      { settings: updated },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
