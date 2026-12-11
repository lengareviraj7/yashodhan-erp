import { z } from "zod";
import { objectIdSchema } from "@/lib/validation/common";

const gstSlabSchema = z
  .number()
  .min(0, "GST rate cannot be negative")
  .max(40, "GST rate cannot exceed 40%");

export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(140),
  partyType: z.enum(["FABRIC_SUPPLIER", "JOB_WORKER", "BOTH"]),
  contactPerson: z.string().trim().max(100).optional().default(""),
  phone: z.string().trim().max(20).optional().default(""),
  email: z.string().trim().email().optional().or(z.literal("")).default(""),
  city: z.string().trim().max(80).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  gstin: z.string().trim().toUpperCase().max(20).optional().default(""),
  stateCode: z.string().trim().max(5).optional().default("27"),
  defaultStitchingRate: z.number().min(0).max(5000).optional().default(0),
  openingBalance: z.number().min(-10000000).max(10000000).optional().default(0),
  notes: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export const rawMaterialSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40),
  name: z.string().trim().min(2).max(140),
  materialType: z.enum(["FABRIC", "TRIM"]).default("FABRIC"),
  fabricType: z.string().trim().max(60).optional().default("Cotton"),
  color: z.string().trim().max(60).optional().default(""),
  gsm: z.number().min(0).max(2000).optional(),
  widthInches: z.number().min(0).max(200).optional(),
  unit: z.enum(["METER", "KG", "PIECE"]).default("METER"),
  reorderLevel: z.number().min(0).max(1000000).optional().default(50),
  openingStock: z.number().min(0).max(10000000).optional().default(0),
  avgCostPerUnit: z.number().min(0).max(1000000).optional().default(0),
  hsnCode: z.string().trim().max(20).optional().default("5208"),
  gstRate: gstSlabSchema.optional().default(5),
  isActive: z.boolean().optional().default(true),
});

export const rawMaterialUpdateSchema = rawMaterialSchema
  .omit({ openingStock: true })
  .partial();

export const rawMaterialAdjustSchema = z.object({
  adjustmentType: z.enum(["ADJUSTMENT_IN", "ADJUSTMENT_OUT"]),
  quantity: z.number().positive("Quantity must be greater than zero"),
  unitCost: z.number().min(0).optional(),
  notes: z
    .string()
    .trim()
    .min(3, "Reason/notes required for stock adjustment")
    .max(300),
});

export const rawPurchaseSchema = z.object({
  supplierId: objectIdSchema,
  supplierInvoiceNo: z.string().trim().max(60).optional().default(""),
  purchaseDate: z.string().min(1),
  discount: z.number().min(0).max(100000000).optional().default(0),
  otherCharges: z.number().min(0).max(100000000).optional().default(0),
  otherChargesLabel: z.string().trim().max(100).optional().default(""),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CREDIT", "CHEQUE"]),
  paymentReferenceNo: z.string().trim().max(80).optional().default(""),
  paidAmount: z.number().min(0).max(100000000).optional().default(0),
  notes: z.string().trim().max(500).optional().default(""),
  items: z
    .array(
      z.object({
        rawMaterialId: objectIdSchema,
        quantity: z.number().positive(),
        ratePerUnit: z.number().min(0),
        gstRate: gstSlabSchema.optional(),
      })
    )
    .min(1, "Add at least one fabric/material line item"),
});

export const supplierPaymentSchema = z.object({
  paymentDate: z.string().min(1, "Payment date is required"),
  amount: z
    .number()
    .positive("Payment amount must be greater than zero")
    .max(100000000),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  referenceNo: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(400).optional().default(""),
  autoAllocateFifo: z.boolean().optional().default(false),
  allocations: z
    .array(
      z.object({
        fabricPurchaseId: objectIdSchema,
        amount: z.number().positive().max(100000000),
      })
    )
    .optional()
    .default([]),
  productionAllocations: z
    .array(
      z.object({
        productionReceiptId: objectIdSchema,
        amount: z.number().positive().max(100000000),
      })
    )
    .optional()
    .default([]),
});

export const referenceImageSchema = z
  .string()
  .trim()
  .max(200000, "Product image payload is too large (max ~150 KB compressed)")
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith("/")) return true;
      if (/^https?:\/\//i.test(val)) return true;
      if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
        return true;
      }
      return false;
    },
    {
      message:
        "Image must be a valid https:// URL, relative / path, or base64 PNG/JPEG/WebP image",
    }
  )
  .optional()
  .default("");

export const productSizeSpecSchema = z.object({
  size: z.string().trim().toUpperCase().min(1).max(16),
  wholesalePrice: z.number().min(0).max(500000),
  mrp: z.number().min(0).max(500000).optional().default(0),
  estimatedCost: z.number().min(0).max(500000).optional().default(0),
  minStockLevel: z.number().int().min(0).max(100000).optional().default(10),
  isActive: z.boolean().optional().default(true),
});

export const productVariantSpecSchema = z.object({
  _id: objectIdSchema.optional(),
  color: z.string().trim().min(1, "Colour is required").max(50),
  size: z.string().trim().toUpperCase().min(1, "Size is required").max(16),
  sku: z.string().trim().toUpperCase().min(2).max(64).optional(),
  openingStock: z.number().int().min(0).max(1000000).optional(),
  adjustedStock: z.number().int().min(0).max(1000000).optional(),
  currentStock: z.number().optional(),
  unitCost: z.number().min(0).max(500000),
  wholesalePrice: z.number().min(0).max(500000),
  mrp: z.number().min(0).max(500000).optional().default(0),
  minStockLevel: z.number().int().min(0).max(100000).optional().default(10),
  isActive: z.boolean().optional().default(true),
});

export const sizeSetSchema = z.object({
  _id: objectIdSchema.optional(),
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().toUpperCase().min(1).max(40),
  color: z.string().trim().max(50).optional().default(""),
  items: z
    .array(
      z.object({
        size: z.string().trim().toUpperCase().min(1).max(16),
        qty: z.number().int().min(1).max(100),
      })
    )
    .min(1),
  discountType: z.enum(["NONE", "FIXED", "PERCENT"]).optional().default("NONE"),
  discountValue: z.number().min(0).max(1000000).optional().default(0),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const standaloneSizeSetSchema = z.object({
  productStyleId: objectIdSchema,
  color: z.string().trim().min(1, "Select a colour").max(50),
  name: z.string().trim().min(1, "Set name is required").max(100),
  code: z.string().trim().toUpperCase().min(1, "Set code is required").max(40),
  items: z
    .array(
      z.object({
        size: z.string().trim().toUpperCase().min(1).max(16),
        qty: z.number().int().min(1).max(100),
      })
    )
    .min(1, "Add at least one size to the set"),
  discountType: z.enum(["NONE", "FIXED", "PERCENT"]).optional().default("NONE"),
  discountValue: z.number().min(0).max(1000000).optional().default(0),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const standaloneSizeSetCreateSchema = standaloneSizeSetSchema
  .omit({ color: true })
  .extend({
    color: z.string().trim().min(1).max(50).optional(),
    colors: z.array(z.string().trim().min(1).max(50)).min(1).max(50).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.color && data.color.trim().length > 0) ||
      (Array.isArray(data.colors) && data.colors.length > 0),
    {
      message: "Select at least one colour",
      path: ["colors"],
    }
  );

export const availableSizesSchema = z
  .object({
    defaultSizes: z
      .array(z.string().trim().toUpperCase().min(1).max(16))
      .min(1, "At least one size is required")
      .max(25)
      .optional(),
    sizeCatalog: z
      .array(
        z.object({
          code: z.string().trim().toUpperCase().min(1).max(16),
          label: z.string().trim().min(1).max(32).optional(),
          isActive: z.boolean().default(true),
          sortOrder: z.number().int().min(0).max(200).optional(),
        })
      )
      .min(1)
      .max(30)
      .optional(),
  })
  .refine(
    (data) =>
      (Array.isArray(data.defaultSizes) && data.defaultSizes.length > 0) ||
      (Array.isArray(data.sizeCatalog) &&
        data.sizeCatalog.some((row) => row.isActive !== false)),
    {
      message: "At least one active size is required",
      path: ["defaultSizes"],
    }
  );

export const productSchema = z
  .object({
    styleCode: z.string().trim().toUpperCase().min(2).max(40),
    name: z.string().trim().min(2).max(140),
    category: z.string().trim().min(1).max(60).optional().default("Casual"),
    fabricType: z.string().trim().min(1).max(80).optional().default("Cotton"),
    fabricDescription: z.string().trim().max(1000).optional().default(""),
    referenceImageUrl: referenceImageSchema,
    sleeveType: z.string().trim().min(1).max(60).optional().default("FULL_SLEEVE"),
    fitType: z.string().trim().min(1).max(60).optional().default("REGULAR_FIT"),
    hsnCode: z.string().trim().max(20).optional().default("6205"),
    gstRate: gstSlabSchema.default(5),
    colors: z
      .array(z.string().trim().min(1).max(50))
      .min(1, "Specify at least one color"),
    sizes: z.array(productSizeSpecSchema).optional().default([]),
    variants: z.array(productVariantSpecSchema).optional(),
    sizeSets: z.array(sizeSetSchema).optional(),
    status: z
      .enum(["ACTIVE", "INACTIVE", "DISCONTINUED", "ARCHIVED"])
      .optional(),
    isActive: z.boolean().optional().default(true),
  })
  .refine(
    (data) =>
      (data.variants && data.variants.length > 0) || data.sizes.length > 0,
    {
      message: "Specify at least one size variant",
      path: ["variants"],
    }
  );

export const jobWorkMaterialInputSchema = z.object({
  rawMaterialId: objectIdSchema,
  quantityIssued: z
    .number()
    .positive("Issued material quantity must be greater than zero")
    .max(1000000),
});

export const jobWorkTargetVariantInputSchema = z.object({
  productVariantId: objectIdSchema,
  plannedQty: z.number().int().min(1).max(1000000),
});

export const jobWorkCreateSchema = z
  .object({
    challanNumber: z.string().trim().toUpperCase().max(40).optional(),
    jobWorkerId: objectIdSchema,
    productStyleId: objectIdSchema,
    primaryColor: z.string().trim().min(1, "Select colour").max(60),
    orderDate: z.string().min(1, "Order date is required"),
    dispatchDate: z.string().optional().default(""),
    expectedReturnDate: z.string().optional().default(""),
    status: z.enum(["DRAFT", "ISSUED"]).optional().default("ISSUED"),
    rawMaterialsIssued: z
      .array(jobWorkMaterialInputSchema)
      .optional()
      .default([]),
    targetVariants: z
      .array(jobWorkTargetVariantInputSchema)
      .min(1, "Specify planned quantity for at least one size"),
    agreedStitchingRatePerPiece: z.number().min(0).max(50000).default(0),
    accessoriesSummary: z.string().trim().max(400).optional().default(""),
    accessoriesCost: z.number().min(0).max(10000000).optional().default(0),
    costAllocationMethod: z
      .enum(["EQUAL_PER_GOOD_SHIRT", "SIZE_WEIGHTED"])
      .optional()
      .default("EQUAL_PER_GOOD_SHIRT"),
    instructions: z.string().trim().max(1000).optional().default(""),
    notes: z.string().trim().max(500).optional().default(""),
  })
  .refine(
    (data) =>
      data.status === "DRAFT" ||
      (Array.isArray(data.rawMaterialsIssued) &&
        data.rawMaterialsIssued.length > 0),
    {
      message:
        "Select at least one raw fabric/material row before dispatching an order",
      path: ["rawMaterialsIssued"],
    }
  );

export const jobWorkUpdateSchema = z.object({
  jobWorkerId: objectIdSchema.optional(),
  productStyleId: objectIdSchema.optional(),
  primaryColor: z.string().trim().min(1).max(60).optional(),
  orderDate: z.string().min(1).optional(),
  expectedReturnDate: z.string().optional(),
  rawMaterialsIssued: z.array(jobWorkMaterialInputSchema).optional(),
  targetVariants: z
    .array(jobWorkTargetVariantInputSchema)
    .min(1, "Specify planned quantity for at least one size")
    .optional(),
  agreedStitchingRatePerPiece: z.number().min(0).max(50000).optional(),
  accessoriesSummary: z.string().trim().max(400).optional(),
  accessoriesCost: z.number().min(0).max(10000000).optional(),
  costAllocationMethod: z
    .enum(["EQUAL_PER_GOOD_SHIRT", "SIZE_WEIGHTED"])
    .optional(),
  instructions: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const jobWorkDispatchSchema = z.object({
  dispatchDate: z.string().optional().default(""),
  rawMaterialsIssued: z
    .array(jobWorkMaterialInputSchema)
    .min(1, "Specify fabric/raw material to issue on dispatch")
    .optional(),
  instructions: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const jobWorkStatusSchema = z.object({
  status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  reason: z.string().trim().max(300).optional().default(""),
});

export const productionReceiptSchema = z
  .object({
    receiptDate: z.string().min(1, "Receipt date is required"),
    items: z
      .array(
        z.object({
          productVariantId: objectIdSchema,
          acceptedQty: z.number().int().min(0).max(1000000).default(0),
          rejectedQty: z.number().int().min(0).max(1000000).default(0),
          weightFactor: z.number().positive().max(10).optional(),
        })
      )
      .min(1, "Enter received shirt quantities"),
    stitchingCharges: z.number().min(0).max(100000000),
    accessoriesCost: z.number().min(0).max(100000000).optional().default(0),
    packagingCost: z.number().min(0).max(100000000).optional().default(0),
    transportCost: z.number().min(0).max(100000000).optional().default(0),
    otherFinishingCost: z.number().min(0).max(100000000).optional().default(0),
    wastageQuantity: z.number().min(0).max(1000000).optional().default(0),
    wastageNotes: z.string().trim().max(300).optional().default(""),
    unusedMaterialsReturned: z
      .array(
        z.object({
          rawMaterialId: objectIdSchema,
          quantityReturned: z.number().positive().max(1000000),
        })
      )
      .optional()
      .default([]),
    allocationMethod: z
      .enum(["EQUAL_PER_GOOD_SHIRT", "SIZE_WEIGHTED"])
      .optional(),
    paidAmount: z.number().min(0).max(100000000).optional().default(0),
    paymentMode: z
      .enum(["CASH", "UPI", "BANK_TRANSFER", "CREDIT", "CHEQUE"])
      .optional()
      .default("CREDIT"),
    paymentReferenceNo: z.string().trim().max(80).optional().default(""),
    markCompleted: z.boolean().optional(),
    notes: z.string().trim().max(500).optional().default(""),
  })
  .refine(
    (data) =>
      data.items.reduce(
        (sum, row) => sum + row.acceptedQty + row.rejectedQty,
        0
      ) > 0,
    {
      message: "Enter at least 1 good or defective shirt",
      path: ["items"],
    }
  );

export const finishedStockAdjustmentSchema = z.object({
  productVariantId: objectIdSchema,
  adjustmentAction: z.enum([
    "INCREASE_SELLABLE",
    "DECREASE_SELLABLE",
    "MARK_DAMAGED",
    "WRITE_OFF_DEFECTIVE",
    "RESTORE_DEFECTIVE",
  ]),
  quantity: z
    .number()
    .int("Adjustment quantity must be a whole number of shirts")
    .min(1, "Adjustment quantity must be at least 1 shirt")
    .max(1000000),
  reason: z
    .string()
    .trim()
    .min(5, "Provide a descriptive reason (minimum 5 characters)")
    .max(300),
  confirmAdjustment: z
    .boolean()
    .refine((val) => val === true, {
      message: "Please confirm this stock adjustment before applying",
    }),
});

export type StockAdjustmentActionInput = z.infer<
  typeof finishedStockAdjustmentSchema
>["adjustmentAction"];

export interface StockAdjustmentFormValidationResult {
  valid: boolean;
  parsedQuantity: number;
  nextSellable: number;
  nextDefective: number;
  wouldGoNegative: boolean;
  reasonLength: number;
  variantError: string | null;
  quantityError: string | null;
  reasonError: string | null;
  confirmError: string | null;
  firstErrorTitle: string | null;
  firstErrorDescription?: string;
}

/**
 * Pure form-level validation for the stock adjustment modal so inline hints,
 * negative-stock guards, and submit error messages share one source of truth.
 */
export function validateStockAdjustmentInput(params: {
  hasVariant: boolean;
  adjustmentAction: StockAdjustmentActionInput;
  quantityRaw: string;
  currentSellable: number;
  currentDefective: number;
  reason: string;
  confirmAdjustment: boolean;
}): StockAdjustmentFormValidationResult {
  const trimmedQty = params.quantityRaw.trim();
  const rawNum = trimmedQty === "" ? Number.NaN : Number(trimmedQty);
  const parsedQuantity =
    Number.isFinite(rawNum) && rawNum > 0 ? Math.trunc(rawNum) : 0;

  let nextSellable = params.currentSellable;
  let nextDefective = params.currentDefective;

  if (parsedQuantity > 0) {
    switch (params.adjustmentAction) {
      case "INCREASE_SELLABLE":
        nextSellable = params.currentSellable + parsedQuantity;
        break;
      case "DECREASE_SELLABLE":
        nextSellable = params.currentSellable - parsedQuantity;
        break;
      case "MARK_DAMAGED":
        nextSellable = params.currentSellable - parsedQuantity;
        nextDefective = params.currentDefective + parsedQuantity;
        break;
      case "WRITE_OFF_DEFECTIVE":
        nextDefective = params.currentDefective - parsedQuantity;
        break;
      case "RESTORE_DEFECTIVE":
        nextDefective = params.currentDefective - parsedQuantity;
        nextSellable = params.currentSellable + parsedQuantity;
        break;
    }
  }

  const wouldGoNegative = nextSellable < 0 || nextDefective < 0;
  const variantError = params.hasVariant ? null : "Select a shirt size variant";

  let quantityError: string | null = null;
  if (
    trimmedQty === "" ||
    !Number.isFinite(rawNum) ||
    Math.trunc(rawNum) <= 0
  ) {
    quantityError = "Enter a quantity of at least 1 piece.";
  } else if (!Number.isInteger(rawNum)) {
    quantityError = "Quantity must be a whole number of shirts.";
  } else if (parsedQuantity > 1000000) {
    quantityError = "Quantity cannot exceed 1,000,000 pieces.";
  } else if (nextSellable < 0) {
    quantityError = `Cannot reduce ${parsedQuantity} pcs — only ${params.currentSellable} sellable pcs in stock.`;
  } else if (nextDefective < 0) {
    quantityError = `Cannot adjust ${parsedQuantity} pcs — only ${params.currentDefective} defective pcs in stock.`;
  }

  const reasonLength = params.reason.trim().length;
  let reasonError: string | null = null;
  if (reasonLength < 5) {
    reasonError = `Enter an adjustment reason (${reasonLength}/5 minimum characters).`;
  } else if (reasonLength > 300) {
    reasonError = "Adjustment reason cannot exceed 300 characters.";
  }

  const confirmError = params.confirmAdjustment
    ? null
    : "Tick to confirm this adjustment";

  let firstErrorTitle: string | null = null;
  let firstErrorDescription: string | undefined;

  if (variantError) {
    firstErrorTitle = variantError;
  } else if (quantityError) {
    if (wouldGoNegative) {
      firstErrorTitle = "Negative stock not permitted";
      firstErrorDescription = quantityError;
    } else {
      firstErrorTitle = quantityError;
    }
  } else if (reasonError) {
    firstErrorTitle = reasonError;
  } else if (confirmError) {
    firstErrorTitle = "Confirmation required";
    firstErrorDescription = confirmError;
  }

  return {
    valid: !variantError && !quantityError && !reasonError && !confirmError,
    parsedQuantity,
    nextSellable,
    nextDefective,
    wouldGoNegative,
    reasonLength,
    variantError,
    quantityError,
    reasonError,
    confirmError,
    firstErrorTitle,
    firstErrorDescription,
  };
}

export const variantMinStockUpdateSchema = z.object({
  minStockLevel: z
    .number()
    .int("Minimum stock level must be a whole number")
    .min(0, "Minimum stock level cannot be negative")
    .max(100000),
});

const optionalGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .max(20)
  .refine(
    (val) =>
      val === "" ||
      /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val),
    {
      message: "Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5)",
    }
  )
  .optional()
  .default("");

export const customerSchema = z.object({
  customerCode: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(30)
    .optional(),
  shopName: z
    .string()
    .trim()
    .min(2, "Retail shop name must be at least 2 characters")
    .max(160),
  ownerName: z.string().trim().max(100).optional().default(""),
  phone: z
    .string()
    .trim()
    .min(6, "Mobile number is required")
    .max(20)
    .refine((val) => val.replace(/\D/g, "").length >= 6, {
      message: "Enter a valid mobile / phone number",
    }),
  alternatePhone: z.string().trim().max(20).optional().default(""),
  email: z.string().trim().email().optional().or(z.literal("")).default(""),
  village: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  district: z.string().trim().max(80).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  state: z.string().trim().max(80).optional().default("Maharashtra"),
  stateCode: z.string().trim().max(5).optional().default("27"),
  pincode: z.string().trim().max(12).optional().default(""),
  gstin: optionalGstinSchema,
  creditLimit: z.number().min(0).max(100000000).optional().default(0),
  paymentTermsDays: z.number().int().min(0).max(365).optional().default(15),
  openingBalance: z
    .number()
    .min(-100000000)
    .max(100000000)
    .optional()
    .default(0),
  notes: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export const customerUpdateSchema = customerSchema.partial();

export const customerPaymentReceiptSchema = z.object({
  receiptDate: z.string().min(1, "Receipt date is required"),
  amount: z
    .number()
    .positive("Amount received must be greater than zero")
    .max(100000000),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  referenceNo: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(400).optional().default(""),
  autoAllocateFifo: z.boolean().optional().default(true),
  allocations: z
    .array(
      z.object({
        salesInvoiceId: objectIdSchema,
        amount: z.number().positive().max(100000000),
      })
    )
    .optional()
    .default([]),
});

export const billingDiscountTypeEnum = z.enum(["NONE", "FIXED", "PERCENT"]);

export const billingSetLineInputSchema = z.object({
  sizeSetId: objectIdSchema,
  color: z.string().trim().max(50).optional(),
  setCount: z.number().int().min(1, "Set count must be at least 1").max(10000),
  gstRate: gstSlabSchema.optional(),
  discountType: billingDiscountTypeEnum.optional().default("NONE"),
  discountValue: z.number().min(0).max(100000000).optional().default(0),
});

export const billingLooseLineInputSchema = z.object({
  productVariantId: objectIdSchema,
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(50000),
  gstRate: gstSlabSchema.optional(),
  discountType: billingDiscountTypeEnum.optional().default("NONE"),
  discountValue: z.number().min(0).max(100000000).optional().default(0),
});

export const billingCreateInvoiceSchema = z
  .object({
    customerId: objectIdSchema,
    invoiceDate: z.string().min(1, "Invoice date is required"),
    dueDate: z.string().trim().optional().default(""),
    place: z.string().trim().max(120).optional().default(""),
    customerName: z.string().trim().max(160).optional(),
    customerAddress: z.string().trim().max(300).optional(),
    customerPhone: z.string().trim().max(20).optional(),
    customerGstin: optionalGstinSchema.optional(),
    isInterState: z.boolean().optional(),
    sizeSetLines: z.array(billingSetLineInputSchema).optional().default([]),
    looseLines: z.array(billingLooseLineInputSchema).optional().default([]),
    billDiscountType: billingDiscountTypeEnum.optional().default("NONE"),
    billDiscountValue: z.number().min(0).max(100000000).optional().default(0),
    paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CREDIT"]),
    amountReceived: z.number().min(0).max(100000000).optional().default(0),
    referenceNo: z.string().trim().max(80).optional().default(""),
    notes: z.string().trim().max(500).optional().default(""),
    receivedBy: z.string().trim().max(120).optional().default(""),
    idempotencyKey: z
      .string()
      .trim()
      .min(8)
      .max(100)
      .optional(),
  })
  .refine(
    (data) => data.sizeSetLines.length + data.looseLines.length > 0,
    {
      message: "Add at least one complete size set or loose shirt line item",
      path: ["sizeSetLines"],
    }
  );

export const salesReturnRefundModeEnum = z.enum([
  "ADJUST_BALANCE",
  "CASH",
  "UPI",
  "BANK_TRANSFER",
]);

export const salesReturnItemInputSchema = z.object({
  productVariantId: objectIdSchema,
  returnedQty: z
    .number()
    .int()
    .min(1, "Return quantity must be at least 1")
    .max(50000),
  restockable: z.boolean().optional().default(true),
  ratePerPiece: z.number().min(0).max(10000000).optional(),
  gstRate: gstSlabSchema.optional(),
});

export const salesReturnCreateSchema = z
  .object({
    customerId: objectIdSchema.optional(),
    salesInvoiceId: objectIdSchema.optional(),
    returnDate: z.string().min(1, "Return date is required"),
    refundMode: salesReturnRefundModeEnum.optional().default("ADJUST_BALANCE"),
    reason: z
      .string()
      .trim()
      .min(2, "Enter a reason for the product return")
      .max(300),
    isInterState: z.boolean().optional(),
    items: z
      .array(salesReturnItemInputSchema)
      .min(1, "Select at least one product to return"),
  })
  .refine((data) => Boolean(data.salesInvoiceId || data.customerId), {
    message: "Select an invoice or customer for the return",
    path: ["customerId"],
  });

export const billingRestoreInvoiceSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(2, "Enter a reason to restore this bill")
    .max(300)
    .optional()
    .default("Test / mistaken bill restored"),
});
