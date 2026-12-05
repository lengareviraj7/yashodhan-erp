import { z } from "zod";

export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Normalizes common Indian phone entry variations (+91, 0 prefix, spaces/hyphens)
 * into raw digits, returning the cleaned 10-digit string when valid.
 */
export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile(raw: string): boolean {
  const normalized = normalizeIndianMobile(raw);
  return INDIAN_MOBILE_REGEX.test(normalized);
}

export const setupBusinessProfileSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Shop / Business name must be at least 2 characters")
    .max(120),
  businessCategory: z
    .string()
    .trim()
    .max(140)
    .optional()
    .default("Shirt Manufacturer & Wholesaler"),
  tagline: z.string().trim().max(160).optional().default(""),
  ownerName: z
    .string()
    .trim()
    .min(2, "Owner name is required")
    .max(100),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizeIndianMobile(v))
    .refine((v) => INDIAN_MOBILE_REGEX.test(v), {
      message: "Enter a valid 10-digit Indian mobile number starting with 6-9",
    }),
  email: z.string().trim().email("Invalid email format").optional().or(z.literal("")),
  address: z.string().trim().min(3, "Business address is required").max(300),
  village: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  state: z.string().trim().max(80).optional().default("Maharashtra"),
  stateCode: z.string().trim().max(5).optional().default("27"),
  pincode: z
    .string()
    .trim()
    .max(12)
    .refine((v) => v === "" || /^\d{6}$/.test(v), {
      message: "PIN code must be 6 digits",
    })
    .optional()
    .default(""),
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
  gstEnabled: z.boolean().default(true),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || GSTIN_REGEX.test(v), {
      message: "Enter a valid 15-character GSTIN or leave blank",
    })
    .optional()
    .default(""),
  defaultGstRate: z.coerce.number().min(0).max(40).default(5),
  taxMode: z.enum(["EXCLUSIVE", "INCLUSIVE"]).default("EXCLUSIVE"),
  roundOffEnabled: z.boolean().default(true),
  defaultPrintFormat: z.enum(["CLASSIC", "A5", "A4", "THERMAL_80"]).default("CLASSIC"),
  invoicePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Invoice prefix is required")
    .max(10)
    .default("VFL"),
  invoiceShowSizeBreakdown: z.boolean().default(true),
  invoiceShowBankDetails: z.boolean().default(true),
  upiId: z.string().trim().max(100).optional().default(""),
  upiName: z.string().trim().max(100).optional().default(""),
  bankName: z.string().trim().max(100).optional().default(""),
  bankAccountNo: z.string().trim().max(50).optional().default(""),
  bankIfsc: z.string().trim().toUpperCase().max(20).optional().default(""),
  termsAndConditions: z.string().trim().max(1000).optional().default(""),
  returnPolicy: z.string().trim().max(1000).optional().default(""),
  defaultSizes: z
    .array(z.string().trim().toUpperCase().min(1).max(16))
    .min(1)
    .optional(),
});

export interface SetupProductRowInput {
  rowId: string;
  rowNumber: number;
  styleName: string;
  styleCode: string;
  fabric: string;
  color: string;
  size: string;
  sku: string;
  unitCost: string | number;
  wholesaleRate: string | number;
  openingStock: string | number;
  minStock: string | number;
  category?: string;
  hsnCode?: string;
  gstRate?: string | number;
}

export interface SetupRawMaterialRowInput {
  rowId: string;
  rowNumber: number;
  fabricName: string;
  color: string;
  availableMetres: string | number;
  averageCost: string | number;
  fabricType?: string;
  fabricCode?: string;
  minStock?: string | number;
  gstRate?: string | number;
}

export interface SetupCustomerRowInput {
  rowId: string;
  rowNumber: number;
  shopName: string;
  ownerName: string;
  mobile: string;
  village: string;
  openingOutstanding: string | number;
  city?: string;
  district?: string;
  address?: string;
  gstin?: string;
  notes?: string;
}

export interface SetupSupplierRowInput {
  rowId: string;
  rowNumber: number;
  supplierName: string;
  partyType?: string;
  contactPerson: string;
  mobile: string;
  city: string;
  address: string;
  gstin?: string;
  stitchingRate?: string | number;
  openingPayable: string | number;
  notes?: string;
}

export interface SetupSizeSetInput {
  id: string;
  styleCode: string;
  color: string;
  setName: string;
  setCode?: string;
  quantities: Record<string, number>;
  isDefault?: boolean;
}

export const setupSizeSetSchema = z.object({
  id: z.string().trim().min(1),
  styleCode: z.string().trim().toUpperCase().min(1, "Style code required").max(40),
  color: z.string().trim().min(1, "Colour required").max(50),
  setName: z.string().trim().min(2, "Set name required").max(100),
  setCode: z.string().trim().toUpperCase().max(40).optional().default(""),
  quantities: z.record(z.string(), z.coerce.number().int().min(0).max(100)),
  isDefault: z.boolean().optional().default(true),
});

export const setupValidateRequestSchema = z.object({
  products: z.array(z.any()).optional().default([]),
  rawMaterials: z.array(z.any()).optional().default([]),
  customers: z.array(z.any()).optional().default([]),
  suppliers: z.array(z.any()).optional().default([]),
  sizeSets: z.array(setupSizeSetSchema).optional().default([]),
  configuredSizes: z.array(z.string().trim().toUpperCase().min(1).max(16)).optional(),
  autoRegisterMissingSizes: z.boolean().optional().default(false),
});

export const setupCommitRequestSchema = z.object({
  mode: z.enum(["ONBOARDING_WIZARD", "STANDALONE_IMPORT"]).default("ONBOARDING_WIZARD"),
  profile: setupBusinessProfileSchema.optional(),
  configuredSizes: z.array(z.string().trim().toUpperCase().min(1).max(16)).optional(),
  autoRegisterMissingSizes: z.boolean().optional().default(false),
  products: z.array(z.any()).optional().default([]),
  sizeSets: z.array(setupSizeSetSchema).optional().default([]),
  rawMaterials: z.array(z.any()).optional().default([]),
  customers: z.array(z.any()).optional().default([]),
  suppliers: z.array(z.any()).optional().default([]),
  fileNames: z
    .object({
      products: z.string().optional(),
      rawMaterials: z.string().optional(),
      customers: z.string().optional(),
      suppliers: z.string().optional(),
    })
    .optional(),
  notes: z.string().trim().max(500).optional().default(""),
});
