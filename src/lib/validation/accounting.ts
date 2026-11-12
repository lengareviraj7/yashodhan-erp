import { z } from "zod";
import { normalizeExpenseCategory } from "@/lib/accounting/constants";

const EXPENSE_CATEGORY_INPUTS = [
  "RENT",
  "ELECTRICITY",
  "SALARY_WAGES",
  "TRANSPORT_FREIGHT",
  "PACKAGING",
  "LOADING_UNLOADING",
  "OFFICE_ADMIN",
  "MARKETING",
  "REPAIRS",
  "MAINTENANCE",
  "OTHER",
] as const;

export const expenseCategorySchema = z
  .enum(EXPENSE_CATEGORY_INPUTS)
  .transform((val) => normalizeExpenseCategory(val));

export const expensePaymentModeSchema = z.enum([
  "CASH",
  "UPI",
  "BANK_TRANSFER",
  "CHEQUE",
]);

export function isSafeExpenseAttachmentUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("..")) {
    return value.length <= 500;
  }
  if (/^https:\/\/[^\s]+$/i.test(value)) {
    return value.length <= 1000;
  }
  if (
    /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i.test(
      value
    )
  ) {
    return value.length <= 580000;
  }
  return false;
}

export const expenseAttachmentUrlSchema = z
  .string()
  .trim()
  .max(580000, "Attachment must be under 400 KB")
  .refine(isSafeExpenseAttachmentUrl, {
    message:
      "Attachment must be a PNG, JPEG, WEBP, PDF upload or a valid HTTPS receipt URL",
  })
  .optional()
  .default("");

export const createExpenseSchema = z.object({
  category: expenseCategorySchema,
  title: z
    .string()
    .trim()
    .min(2, "Expense title or summary is required")
    .max(140)
    .optional(),
  description: z.string().trim().max(500).optional().default(""),
  expenseDate: z.string().min(1, "Expense date is required"),
  amount: z
    .number()
    .positive("Expense amount must be greater than zero")
    .max(100000000),
  gstAmount: z
    .number()
    .min(0, "GST amount cannot be negative")
    .max(100000000)
    .optional()
    .default(0),
  paymentMode: expensePaymentModeSchema,
  paidTo: z.string().trim().max(140).optional().default(""),
  referenceNo: z.string().trim().max(80).optional().default(""),
  attachmentUrl: expenseAttachmentUrlSchema,
  attachmentName: z.string().trim().max(140).optional().default(""),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const expenseCorrectionSchema = z
  .object({
    mode: z.enum(["CORRECT", "REVERSE"]),
    reason: z
      .string()
      .trim()
      .min(5, "Audit correction reason must be at least 5 characters")
      .max(300),
    category: expenseCategorySchema.optional(),
    title: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(500).optional(),
    expenseDate: z.string().min(1).optional(),
    amount: z.number().positive("Amount must be greater than zero").max(100000000).optional(),
    gstAmount: z.number().min(0).max(100000000).optional(),
    paymentMode: expensePaymentModeSchema.optional(),
    paidTo: z.string().trim().max(140).optional(),
    referenceNo: z.string().trim().max(80).optional(),
    attachmentUrl: expenseAttachmentUrlSchema.optional(),
    attachmentName: z.string().trim().max(140).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "CORRECT") {
      if (data.amount === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["amount"],
          message: "Corrected expense amount is required",
        });
      }
      if (!data.category) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["category"],
          message: "Expense category is required for correction",
        });
      }
      if (!data.expenseDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["expenseDate"],
          message: "Expense date is required for correction",
        });
      }
      if (!data.paymentMode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["paymentMode"],
          message: "Payment method is required for correction",
        });
      }
    }
  });

export type ExpenseCorrectionInput = z.infer<typeof expenseCorrectionSchema>;
