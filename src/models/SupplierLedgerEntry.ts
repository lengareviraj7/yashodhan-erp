import mongoose, { Schema, Types } from "mongoose";
import {
  integerValidator,
  nonNegativeIntValidator,
} from "@/lib/db/validators";

export type SupplierLedgerEntryType =
  | "OPENING_BALANCE"
  | "FABRIC_PURCHASE"
  | "JOB_WORK_CHARGE"
  | "SUPPLIER_PAYMENT"
  | "PURCHASE_RETURN"
  | "ADJUSTMENT"
  | "REVERSAL";

export type SupplierLedgerRefType =
  | "SUPPLIER"
  | "FABRIC_PURCHASE"
  | "PRODUCTION_RECEIPT"
  | "PAYMENT_OUT"
  | "MANUAL";

export interface ISupplierLedgerEntry {
  _id: Types.ObjectId;
  supplierId: Types.ObjectId;
  entryDate: Date;
  entryType: SupplierLedgerEntryType;
  creditPaise: number;
  debitPaise: number;
  runningBalancePaise: number;
  paymentMode?: string;
  referenceType: SupplierLedgerRefType;
  referenceId: Types.ObjectId;
  referenceNumber: string;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierLedgerEntrySchema = new Schema<ISupplierLedgerEntry>(
  {
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    entryDate: { type: Date, required: true, index: true },
    entryType: {
      type: String,
      enum: [
        "OPENING_BALANCE",
        "FABRIC_PURCHASE",
        "JOB_WORK_CHARGE",
        "SUPPLIER_PAYMENT",
        "PURCHASE_RETURN",
        "ADJUSTMENT",
        "REVERSAL",
      ],
      required: true,
      index: true,
    },
    creditPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    debitPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    runningBalancePaise: {
      type: Number,
      required: true,
      validate: integerValidator,
    },
    paymentMode: { type: String, trim: true },
    referenceType: {
      type: String,
      enum: [
        "SUPPLIER",
        "FABRIC_PURCHASE",
        "PRODUCTION_RECEIPT",
        "PAYMENT_OUT",
        "MANUAL",
      ],
      required: true,
    },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    referenceNumber: { type: String, required: true, trim: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

SupplierLedgerEntrySchema.pre("validate", function () {
  if (this.creditPaise > 0 && this.debitPaise > 0) {
    throw new Error(
      "SupplierLedgerEntry cannot have both creditPaise and debitPaise > 0"
    );
  }
  if (
    this.entryType !== "OPENING_BALANCE" &&
    this.creditPaise === 0 &&
    this.debitPaise === 0
  ) {
    throw new Error(
      "SupplierLedgerEntry requires either creditPaise or debitPaise > 0"
    );
  }
});

SupplierLedgerEntrySchema.index({ supplierId: 1, entryDate: -1, createdAt: -1 });
SupplierLedgerEntrySchema.index({ referenceType: 1, referenceId: 1 });

export const SupplierLedgerEntry =
  (mongoose.models.SupplierLedgerEntry as mongoose.Model<ISupplierLedgerEntry>) ||
  mongoose.model<ISupplierLedgerEntry>(
    "SupplierLedgerEntry",
    SupplierLedgerEntrySchema
  );
