import { z } from "zod";
import { USER_ROLES } from "@/lib/validation/common";
import {
  strongPasswordSchema,
  usernameSchema,
} from "@/lib/validation/auth";

export const bootstrapSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().max(100).optional().default(""),
  phone: z.string().trim().max(20).optional().default(""),
  username: usernameSchema,
  name: z.string().trim().min(2).max(100),
  password: strongPasswordSchema,
  setupKey: z.string().trim().max(200).optional(),
});

export const createUserSchema = z.object({
  username: usernameSchema,
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().default(""),
  role: z.enum(USER_ROLES),
  password: strongPasswordSchema,
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  newPassword: strongPasswordSchema.optional(),
  revokeSessions: z.boolean().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: strongPasswordSchema,
});

export const taxCategoryConfigSchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(32),
  name: z.string().trim().min(1).max(80),
  hsnCode: z.string().trim().max(20).optional().default("6205"),
  gstRate: z.number().min(0).max(40),
  description: z.string().trim().max(200).optional().default(""),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const sizeCatalogItemSchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(16),
  label: z.string().trim().min(1).max(32).optional(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(200).optional(),
});

export const namedCodeOptionSchema = z.object({
  code: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(60),
});

export const companySettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  businessCategory: z
    .string()
    .trim()
    .max(140)
    .optional()
    .default("Shirt Manufacturer & Wholesaler"),
  tagline: z.string().trim().max(160).optional().default(""),
  logoUrl: z
    .string()
    .trim()
    .max(300000)
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("/") ||
        val.startsWith("https://") ||
        /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(
          val
        ),
      { message: "Logo must be an HTTPS URL, local path, or PNG/JPEG/WEBP image" }
    )
    .optional()
    .default(""),
  ownerName: z.string().trim().max(100).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  email: z.string().trim().max(100).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  village: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  state: z.string().trim().max(80).optional().default("Maharashtra"),
  stateCode: z.string().trim().max(5).optional().default("27"),
  pincode: z.string().trim().max(12).optional().default(""),
  gstin: z.string().trim().toUpperCase().max(20).optional().default(""),
  gstEnabled: z.boolean().optional().default(true),
  defaultGstRate: z
    .number()
    .min(0, "GST rate cannot be negative")
    .max(40, "GST rate cannot exceed 40%")
    .optional()
    .default(5),
  taxCategories: z.array(taxCategoryConfigSchema).max(20).optional(),
  taxMode: z.enum(["EXCLUSIVE", "INCLUSIVE"]).optional().default("EXCLUSIVE"),
  roundOffEnabled: z.boolean().optional().default(true),
  defaultPrintFormat: z
    .enum(["CLASSIC", "A5", "A4", "THERMAL_80"])
    .optional()
    .default("CLASSIC"),
  invoiceShowSizeBreakdown: z.boolean().optional().default(true),
  invoiceShowBankDetails: z.boolean().optional().default(true),
  upiId: z.string().trim().max(100).optional().default(""),
  upiName: z.string().trim().max(100).optional().default(""),
  bankName: z.string().trim().max(100).optional().default(""),
  bankAccountNo: z.string().trim().max(50).optional().default(""),
  bankIfsc: z.string().trim().toUpperCase().max(20).optional().default(""),
  invoicePrefix: z.string().trim().toUpperCase().min(1).max(10),
  jobChallanPrefix: z.string().trim().toUpperCase().min(1).max(10),
  purchasePrefix: z.string().trim().toUpperCase().min(1).max(10),
  productionReceiptPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(10)
    .optional()
    .default("PRD"),
  returnPrefix: z.string().trim().toUpperCase().min(1).max(10),
  receiptPrefix: z.string().trim().toUpperCase().min(1).max(10),
  paymentPrefix: z.string().trim().toUpperCase().min(1).max(10),
  expensePrefix: z.string().trim().toUpperCase().min(1).max(10),
  defaultSizes: z.array(z.string().trim().toUpperCase().min(1).max(16)).min(1),
  sizeCatalog: z.array(sizeCatalogItemSchema).max(30).optional(),
  productCategories: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
  fabricTypes: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
  colorCatalog: z.array(z.string().trim().min(1).max(50)).max(80).optional(),
  sleeveTypes: z.array(namedCodeOptionSchema).max(30).optional(),
  fitTypes: z.array(namedCodeOptionSchema).max(30).optional(),
  lowStockThreshold: z.number().int().min(0).max(10000),
  rawMaterialLowStockThreshold: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .optional()
    .default(50),
  defaultCreditDays: z.number().int().min(0).max(365).optional().default(15),
  currency: z.enum(["INR"]).optional().default("INR"),
  dateFormat: z
    .enum(["DD/MM/YYYY", "DD MMM YYYY", "YYYY-MM-DD"])
    .optional()
    .default("DD/MM/YYYY"),
  timeZone: z.string().trim().min(2).max(60).optional().default("Asia/Kolkata"),
  defaultPaymentMethod: z
    .enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CREDIT"])
    .optional()
    .default("CASH"),
  termsAndConditions: z.string().trim().max(1000).optional().default(""),
  returnPolicy: z.string().trim().max(1000).optional().default(""),
  whatsappSettings: z
    .object({
      invoiceTemplate: z.string().trim().max(2000).optional(),
      reminderTemplate: z.string().trim().max(2000).optional(),
      publicLinkExpiryDays: z.number().int().min(1).max(365).optional(),
    })
    .optional(),
});
