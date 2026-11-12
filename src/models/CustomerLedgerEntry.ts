import mongoose, { Schema, Types } from "mongoose";
import {
  integerValidator,
  nonNegativeIntValidator,
} from "@/lib/db/validators";

export type CustomerLedgerEntryType =
  | "OPENING_BALANCE"
  | "SALES_INVOICE"
  | "PAYMENT_RECEIPT"
  | "SALES_RETURN"
  | "DEBIT_ADJUSTMENT"
  | "CREDIT_NOTE"
  | "REVERSAL";

export type CustomerLedgerRefType =
  | "CUSTOMER"
  | "SALES_INVOICE"
  | "PAYMENT_RECEIPT"
  | "SALES_RETURN"
  | "MANUAL";

export interface ICustomerLedgerEntry {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  entryDate: Date;
  entryType: CustomerLedgerEntryType;
  debitPaise: number;
  creditPaise: number;
  runningBalancePaise: number;
  paymentMode?: string;
  referenceType: CustomerLedgerRefType;
  referenceId: Types.ObjectId;
  referenceNumber: string;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerLedgerEntrySchema = new Schema<ICustomerLedgerEntry>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    entryDate: { type: Date, required: true, index: true },
    entryType: {
      type: String,
      enum: [
        "OPENING_BALANCE",
        "SALES_INVOICE",
        "PAYMENT_RECEIPT",
        "SALES_RETURN",
        "DEBIT_ADJUSTMENT",
        "CREDIT_NOTE",
        "REVERSAL",
      ],
      required: true,
      index: true,
    },
    debitPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    creditPaise: {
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
        "CUSTOMER",
        "SALES_INVOICE",
        "PAYMENT_RECEIPT",
        "SALES_RETURN",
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

CustomerLedgerEntrySchema.pre("validate", function () {
  if (this.debitPaise > 0 && this.creditPaise > 0) {
    throw new Error(
      "CustomerLedgerEntry cannot have both debitPaise and creditPaise > 0"
    );
  }
  if (
    this.entryType !== "OPENING_BALANCE" &&
    this.debitPaise === 0 &&
    this.creditPaise === 0
  ) {
    throw new Error(
      "CustomerLedgerEntry requires either debitPaise or creditPaise > 0"
    );
  }
});

CustomerLedgerEntrySchema.index({ customerId: 1, entryDate: -1, createdAt: -1 });
CustomerLedgerEntrySchema.index({ referenceType: 1, referenceId: 1 });

export const CustomerLedgerEntry =
  (mongoose.models.CustomerLedgerEntry as mongoose.Model<ICustomerLedgerEntry>) ||
  mongoose.model<ICustomerLedgerEntry>(
    "CustomerLedgerEntry",
    CustomerLedgerEntrySchema
  );
