import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, positiveIntValidator } from "@/lib/db/validators";

export type ExpenseCategory =
  | "RENT"
  | "ELECTRICITY"
  | "SALARY_WAGES"
  | "TRANSPORT_FREIGHT"
  | "PACKAGING"
  | "LOADING_UNLOADING"
  | "OFFICE_ADMIN"
  | "MARKETING"
  | "REPAIRS"
  | "MAINTENANCE"
  | "OTHER";

export type ExpensePaymentMode = "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
export type ExpenseStatus = "POSTED" | "CANCELLED";
export type ExpenseEntryType = "EXPENSE" | "CORRECTION";

export interface IExpense {
  _id: Types.ObjectId;
  expenseNumber: string;
  category: ExpenseCategory;
  title: string;
  description: string;
  expenseDate: Date;
  amountPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  paymentMode: ExpensePaymentMode;
  paidTo: string;
  referenceNo: string;
  attachmentUrl: string;
  attachmentName: string;
  entryType: ExpenseEntryType;
  parentExpenseId?: Types.ObjectId;
  parentExpenseNumber?: string;
  correctionReason?: string;
  supersededByExpenseId?: Types.ObjectId;
  supersededByExpenseNumber?: string;
  status: ExpenseStatus;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelReason?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExpenseSchema = new Schema<IExpense>(
  {
    expenseNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    category: {
      type: String,
      enum: [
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
      ],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    expenseDate: { type: Date, required: true, index: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    gstAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    paymentMode: {
      type: String,
      enum: ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"],
      required: true,
    },
    paidTo: { type: String, trim: true, default: "", maxlength: 140 },
    referenceNo: { type: String, trim: true, default: "", maxlength: 80 },
    attachmentUrl: { type: String, trim: true, default: "", maxlength: 600000 },
    attachmentName: { type: String, trim: true, default: "", maxlength: 140 },
    entryType: {
      type: String,
      enum: ["EXPENSE", "CORRECTION"],
      required: true,
      default: "EXPENSE",
    },
    parentExpenseId: { type: Schema.Types.ObjectId, ref: "Expense", index: true },
    parentExpenseNumber: { type: String, trim: true, uppercase: true },
    correctionReason: { type: String, trim: true, maxlength: 300 },
    supersededByExpenseId: { type: Schema.Types.ObjectId, ref: "Expense" },
    supersededByExpenseNumber: { type: String, trim: true, uppercase: true },
    status: {
      type: String,
      enum: ["POSTED", "CANCELLED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    cancelReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

ExpenseSchema.pre("validate", function () {
  if (Number.isInteger(this.amountPaise)) {
    const gst = Number.isInteger(this.gstAmountPaise) ? this.gstAmountPaise : 0;
    this.gstAmountPaise = gst;
    this.totalAmountPaise = this.amountPaise + gst;
  }
});

ExpenseSchema.index({ category: 1, expenseDate: -1 });
ExpenseSchema.index({ status: 1, expenseDate: -1 });

export const Expense =
  (mongoose.models.Expense as mongoose.Model<IExpense>) ||
  mongoose.model<IExpense>("Expense", ExpenseSchema);
