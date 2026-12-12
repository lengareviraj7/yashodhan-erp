import mongoose, { Schema, Types } from "mongoose";
import { gstRateValidator, nonNegativeIntValidator, PAYMENT_MODES } from "@/lib/db/validators";
import {
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  DEFAULT_TAX_CATEGORIES,
  buildDefaultSizeCatalog,
  type NamedCodeOption,
  type ShopCurrencyCode,
  type ShopDateFormat,
  type ShopDefaultPaymentMethod,
  type SizeCatalogItem,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";

import {
  DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
  DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
} from "@/lib/whatsapp/messages";
import { DEFAULT_PUBLIC_LINK_EXPIRY_DAYS } from "@/lib/whatsapp/tokens";

export type ShopTaxMode = "EXCLUSIVE" | "INCLUSIVE";
export type InvoicePrintFormat = "CLASSIC" | "A5" | "A4" | "THERMAL_80";

export interface ShopWhatsAppSettings {
  invoiceTemplate: string;
  reminderTemplate: string;
  publicLinkExpiryDays: number;
}

export interface IShopSettings {
  _id: Types.ObjectId;
  key: string;
  companyName: string;
  businessCategory: string;
  tagline: string;
  logoUrl: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  village: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  gstin: string;
  gstEnabled: boolean;
  defaultGstRate: number;
  taxCategories: TaxCategoryConfig[];
  taxMode: ShopTaxMode;
  roundOffEnabled: boolean;
  defaultPrintFormat: InvoicePrintFormat;
  invoiceShowSizeBreakdown: boolean;
  invoiceShowBankDetails: boolean;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  invoicePrefix: string;
  jobChallanPrefix: string;
  purchasePrefix: string;
  productionReceiptPrefix: string;
  returnPrefix: string;
  receiptPrefix: string;
  paymentPrefix: string;
  expensePrefix: string;
  defaultSizes: string[];
  sizeCatalog: SizeCatalogItem[];
  productCategories: string[];
  fabricTypes: string[];
  colorCatalog: string[];
  sleeveTypes: NamedCodeOption[];
  fitTypes: NamedCodeOption[];
  lowStockThreshold: number;
  rawMaterialLowStockThreshold: number;
  defaultCreditDays: number;
  currency: ShopCurrencyCode;
  dateFormat: ShopDateFormat;
  timeZone: string;
  defaultPaymentMethod: ShopDefaultPaymentMethod;
  termsAndConditions: string;
  returnPolicy: string;
  whatsappSettings?: ShopWhatsAppSettings;
  onboardingCompleted: boolean;
  onboardingCompletedAt?: Date;
  onboardingCompletedBy?: Types.ObjectId;
  onboardingDismissedAt?: Date;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const TaxCategorySchema = new Schema<TaxCategoryConfig>(
  {
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    hsnCode: { type: String, trim: true, default: "6205", maxlength: 20 },
    gstRate: { type: Number, required: true, validate: gstRateValidator },
    description: { type: String, trim: true, default: "", maxlength: 200 },
    isDefault: { type: Boolean, required: true, default: false },
    isActive: { type: Boolean, required: true, default: true },
  },
  { _id: false }
);

const SizeCatalogSchema = new Schema<SizeCatalogItem>(
  {
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 16 },
    label: { type: String, required: true, trim: true, maxlength: 32 },
    isActive: { type: Boolean, required: true, default: true },
    sortOrder: { type: Number, required: true, default: 0, validate: nonNegativeIntValidator },
  },
  { _id: false }
);

const NamedCodeOptionSchema = new Schema<NamedCodeOption>(
  {
    code: { type: String, required: true, trim: true, maxlength: 40 },
    label: { type: String, required: true, trim: true, maxlength: 60 },
  },
  { _id: false }
);

const WhatsAppSettingsSchema = new Schema<ShopWhatsAppSettings>(
  {
    invoiceTemplate: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
    },
    reminderTemplate: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
    },
    publicLinkExpiryDays: {
      type: Number,
      default: DEFAULT_PUBLIC_LINK_EXPIRY_DAYS,
      min: 1,
      max: 365,
    },
  },
  { _id: false }
);

const ShopSettingsSchema = new Schema<IShopSettings>(
  {
    key: { type: String, required: true, unique: true, default: "DEFAULT" },
    companyName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
      default: "Yashodhan Garments",
    },
    businessCategory: {
      type: String,
      trim: true,
      maxlength: 140,
      default: "Shirt Manufacturer & Wholesaler",
    },
    tagline: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "Wholesale Cotton, Linen & Formal Shirts",
    },
    logoUrl: {
      type: String,
      trim: true,
      maxlength: 300000,
      default: "",
    },
    ownerName: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    address: { type: String, trim: true, default: "" },
    village: { type: String, trim: true, default: "", maxlength: 80 },
    city: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "Maharashtra" },
    stateCode: { type: String, trim: true, default: "27" },
    pincode: { type: String, trim: true, default: "", maxlength: 12 },
    gstin: { type: String, trim: true, uppercase: true, default: "" },
    gstEnabled: { type: Boolean, required: true, default: true },
    defaultGstRate: {
      type: Number,
      required: true,
      default: 5,
      validate: gstRateValidator,
    },
    taxCategories: {
      type: [TaxCategorySchema],
      default: () => DEFAULT_TAX_CATEGORIES.map((t) => ({ ...t })),
    },
    taxMode: {
      type: String,
      enum: ["EXCLUSIVE", "INCLUSIVE"],
      required: true,
      default: "EXCLUSIVE",
    },
    roundOffEnabled: { type: Boolean, required: true, default: true },
    defaultPrintFormat: {
      type: String,
      enum: ["CLASSIC", "A5", "A4", "THERMAL_80"],
      required: true,
      default: "CLASSIC",
    },
    invoiceShowSizeBreakdown: { type: Boolean, required: true, default: true },
    invoiceShowBankDetails: { type: Boolean, required: true, default: true },
    upiId: { type: String, trim: true, default: "" },
    upiName: { type: String, trim: true, default: "" },
    bankName: { type: String, trim: true, default: "" },
    bankAccountNo: { type: String, trim: true, default: "" },
    bankIfsc: { type: String, trim: true, uppercase: true, default: "" },
    invoicePrefix: { type: String, trim: true, uppercase: true, default: "VFL" },
    jobChallanPrefix: {
      type: String,
      trim: true,
      uppercase: true,
      default: "JOB",
    },
    purchasePrefix: {
      type: String,
      trim: true,
      uppercase: true,
      default: "PUR",
    },
    productionReceiptPrefix: {
      type: String,
      trim: true,
      uppercase: true,
      default: "PRD",
    },
    returnPrefix: { type: String, trim: true, uppercase: true, default: "SRN" },
    receiptPrefix: { type: String, trim: true, uppercase: true, default: "RCP" },
    paymentPrefix: { type: String, trim: true, uppercase: true, default: "PAY" },
    expensePrefix: { type: String, trim: true, uppercase: true, default: "EXP" },
    defaultSizes: {
      type: [String],
      default: ["S", "M", "L", "XL", "XXL", "3XL"],
    },
    sizeCatalog: {
      type: [SizeCatalogSchema],
      default: () => buildDefaultSizeCatalog(),
    },
    productCategories: {
      type: [String],
      default: () => [...DEFAULT_PRODUCT_CATEGORIES],
    },
    fabricTypes: {
      type: [String],
      default: () => [...DEFAULT_FABRIC_TYPES],
    },
    colorCatalog: {
      type: [String],
      default: () => [...DEFAULT_COLOR_CATALOG],
    },
    sleeveTypes: {
      type: [NamedCodeOptionSchema],
      default: () => DEFAULT_SLEEVE_TYPES.map((o) => ({ ...o })),
    },
    fitTypes: {
      type: [NamedCodeOptionSchema],
      default: () => DEFAULT_FIT_TYPES.map((o) => ({ ...o })),
    },
    lowStockThreshold: {
      type: Number,
      default: 10,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    rawMaterialLowStockThreshold: {
      type: Number,
      default: 50,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    defaultCreditDays: {
      type: Number,
      default: 15,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },
    dateFormat: {
      type: String,
      enum: ["DD/MM/YYYY", "DD MMM YYYY", "YYYY-MM-DD"],
      default: "DD/MM/YYYY",
    },
    timeZone: {
      type: String,
      trim: true,
      default: "Asia/Kolkata",
      maxlength: 60,
    },
    defaultPaymentMethod: {
      type: String,
      enum: [...PAYMENT_MODES],
      default: "CASH",
    },
    termsAndConditions: {
      type: String,
      default:
        "1. Goods once sold will not be taken back without prior approval. 2. Subject to local jurisdiction. 3. Please verify size sets on delivery.",
    },
    returnPolicy: {
      type: String,
      default:
        "Manufacturing defect or size-mix discrepancy exchange within 7 days of delivery with original tags & intact packing. No cash refund after dispatch.",
    },
    whatsappSettings: {
      type: WhatsAppSettingsSchema,
      default: () => ({
        invoiceTemplate: DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
        reminderTemplate: DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
        publicLinkExpiryDays: DEFAULT_PUBLIC_LINK_EXPIRY_DAYS,
      }),
    },
    onboardingCompleted: { type: Boolean, required: true, default: false },
    onboardingCompletedAt: { type: Date },
    onboardingCompletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    onboardingDismissedAt: { type: Date },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const ShopSettings =
  (mongoose.models.ShopSettings as mongoose.Model<IShopSettings>) ||
  mongoose.model<IShopSettings>("ShopSettings", ShopSettingsSchema);

function hydrateSettingsDefaults(doc: IShopSettings): IShopSettings {
  const defaultSizes =
    Array.isArray(doc.defaultSizes) && doc.defaultSizes.length > 0
      ? doc.defaultSizes
      : ["S", "M", "L", "XL", "XXL", "3XL"];
  return {
    ...doc,
    village: doc.village ?? "",
    pincode: doc.pincode ?? "",
    defaultSizes,
    taxCategories:
      Array.isArray(doc.taxCategories) && doc.taxCategories.length > 0
        ? doc.taxCategories
        : DEFAULT_TAX_CATEGORIES.map((t) => ({ ...t })),
    sizeCatalog:
      Array.isArray(doc.sizeCatalog) && doc.sizeCatalog.length > 0
        ? doc.sizeCatalog
        : buildDefaultSizeCatalog(defaultSizes),
    productCategories:
      Array.isArray(doc.productCategories) && doc.productCategories.length > 0
        ? doc.productCategories
        : [...DEFAULT_PRODUCT_CATEGORIES],
    fabricTypes:
      Array.isArray(doc.fabricTypes) && doc.fabricTypes.length > 0
        ? doc.fabricTypes
        : [...DEFAULT_FABRIC_TYPES],
    colorCatalog:
      Array.isArray(doc.colorCatalog) && doc.colorCatalog.length > 0
        ? doc.colorCatalog
        : [...DEFAULT_COLOR_CATALOG],
    sleeveTypes:
      Array.isArray(doc.sleeveTypes) && doc.sleeveTypes.length > 0
        ? doc.sleeveTypes
        : DEFAULT_SLEEVE_TYPES.map((o) => ({ ...o })),
    fitTypes:
      Array.isArray(doc.fitTypes) && doc.fitTypes.length > 0
        ? doc.fitTypes
        : DEFAULT_FIT_TYPES.map((o) => ({ ...o })),
    currency: doc.currency ?? "INR",
    dateFormat: doc.dateFormat ?? "DD/MM/YYYY",
    timeZone: doc.timeZone ?? "Asia/Kolkata",
    defaultPaymentMethod: doc.defaultPaymentMethod ?? "CASH",
    invoiceShowSizeBreakdown: doc.invoiceShowSizeBreakdown ?? true,
    invoiceShowBankDetails: doc.invoiceShowBankDetails ?? true,
    rawMaterialLowStockThreshold: doc.rawMaterialLowStockThreshold ?? 50,
    whatsappSettings: {
      invoiceTemplate:
        doc.whatsappSettings?.invoiceTemplate?.trim() ||
        DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
      reminderTemplate:
        doc.whatsappSettings?.reminderTemplate?.trim() ||
        DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
      publicLinkExpiryDays: Math.min(
        365,
        Math.max(
          1,
          Math.round(
            doc.whatsappSettings?.publicLinkExpiryDays ??
              DEFAULT_PUBLIC_LINK_EXPIRY_DAYS
          )
        )
      ),
    },
    onboardingCompleted: Boolean(doc.onboardingCompleted ?? false),
  };
}

export async function getShopSettings(): Promise<IShopSettings> {
  const existing = await ShopSettings.findOne({ key: "DEFAULT" }).lean();
  if (existing) return hydrateSettingsDefaults(existing as IShopSettings);

  const created = await ShopSettings.findOneAndUpdate(
    { key: "DEFAULT" },
    { $setOnInsert: { key: "DEFAULT" } },
    { upsert: true, returnDocument: "after" }
  ).lean();
  return hydrateSettingsDefaults(created as IShopSettings);
}
