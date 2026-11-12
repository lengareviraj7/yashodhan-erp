import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, positiveIntValidator } from "@/lib/db/validators";

export type ReceiptPaymentMode = "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
export type PaymentReceiptStatus = "POSTED" | "REVERSED";

export interface IPaymentAllocation {
  salesInvoiceId: Types.ObjectId;
  invoiceNumber: string;
  allocatedPaise: number;
}

export interface IPaymentReceipt {
  _id: Types.ObjectId;
  receiptNumber: string;
  customerId: Types.ObjectId;
  customerName: string;
  receiptDate: Date;
  amountPaise: number;
  paymentMode: ReceiptPaymentMode;
  referenceNo: string;
  allocations: IPaymentAllocation[];
  unallocatedPaise: number;
  status: PaymentReceiptStatus;
  notes: string;
  reversedAt?: Date;
  reversedBy?: Types.ObjectId;
  reversalReason?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentAllocationSchema = new Schema<IPaymentAllocation>(
  {
    salesInvoiceId: {
      type: Schema.Types.ObjectId,
      ref: "SalesInvoice",
      required: true,
    },
    invoiceNumber: { type: String, required: true, trim: true, uppercase: true },
    allocatedPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
  },
  { _id: false }
);

const PaymentReceiptSchema = new Schema<IPaymentReceipt>(
  {
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    customerName: { type: String, required: true, trim: true },
    receiptDate: { type: Date, required: true, index: true },
    amountPaise: {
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
    referenceNo: { type: String, trim: true, default: "" },
    allocations: { type: [PaymentAllocationSchema], default: [] },
    unallocatedPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    status: {
      type: String,
      enum: ["POSTED", "REVERSED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    notes: { type: String, trim: true, default: "" },
    reversedAt: { type: Date },
    reversedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reversalReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

PaymentReceiptSchema.pre("validate", function () {
  const allocated = (this.allocations ?? []).reduce(
    (sum, item) => sum + item.allocatedPaise,
    0
  );
  if (allocated > this.amountPaise) {
    throw new Error(
      "Total invoice allocations cannot exceed PaymentReceipt amountPaise"
    );
  }
  this.unallocatedPaise = this.amountPaise - allocated;
});

PaymentReceiptSchema.index({ customerId: 1, receiptDate: -1 });
PaymentReceiptSchema.index({ paymentMode: 1, receiptDate: -1 });

export const PaymentReceipt =
  (mongoose.models.PaymentReceipt as mongoose.Model<IPaymentReceipt>) ||
  mongoose.model<IPaymentReceipt>("PaymentReceipt", PaymentReceiptSchema);
