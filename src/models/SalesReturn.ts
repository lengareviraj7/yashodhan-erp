import mongoose, { Schema, Types } from "mongoose";
import {
  gstRateValidator,
  integerValidator,
  nonNegativeIntValidator,
  positiveIntValidator,
} from "@/lib/db/validators";

export type SalesReturnRefundMode =
  | "ADJUST_BALANCE"
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER";
export type SalesReturnStatus = "POSTED" | "CANCELLED";

export interface ISalesReturnItem {
  productVariantId: Types.ObjectId;
  sku: string;
  productName: string;
  color: string;
  size: string;
  returnedQty: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  restockable: boolean;
}

export interface ISalesReturn {
  _id: Types.ObjectId;
  returnNumber: string;
  customerId: Types.ObjectId;
  customerName: string;
  salesInvoiceId?: Types.ObjectId;
  originalInvoiceNumber: string;
  returnDate: Date;
  isInterState: boolean;
  items: ISalesReturnItem[];
  totalReturnedPieces: number;
  subtotalTaxablePaise: number;
  totalGstPaise: number;
  roundOffPaise: number;
  totalReturnPaise: number;
  refundMode: SalesReturnRefundMode;
  status: SalesReturnStatus;
  reason: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const SalesReturnItemSchema = new Schema<ISalesReturnItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      required: true,
    },
    sku: { type: String, required: true, trim: true, uppercase: true },
    productName: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true, uppercase: true },
    returnedQty: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    ratePerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    costPerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    gstRate: { type: Number, required: true, validate: gstRateValidator },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    cgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    sgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    igstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    restockable: { type: Boolean, required: true, default: true },
  },
  { _id: false }
);

const SalesReturnSchema = new Schema<ISalesReturn>(
  {
    returnNumber: {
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
    salesInvoiceId: {
      type: Schema.Types.ObjectId,
      ref: "SalesInvoice",
      index: true,
    },
    originalInvoiceNumber: { type: String, trim: true, uppercase: true, default: "" },
    returnDate: { type: Date, required: true, index: true },
    isInterState: { type: Boolean, default: false },
    items: {
      type: [SalesReturnItemSchema],
      required: true,
      validate: {
        validator: (items: ISalesReturnItem[]) =>
          Array.isArray(items) && items.length > 0,
        message: "SalesReturn must contain at least one returned item",
      },
    },
    totalReturnedPieces: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    subtotalTaxablePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalGstPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    roundOffPaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    totalReturnPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    refundMode: {
      type: String,
      enum: ["ADJUST_BALANCE", "CASH", "UPI", "BANK_TRANSFER"],
      required: true,
      default: "ADJUST_BALANCE",
    },
    status: {
      type: String,
      enum: ["POSTED", "CANCELLED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

SalesReturnSchema.pre("validate", function () {
  if (Array.isArray(this.items) && this.items.length > 0) {
    this.totalReturnedPieces = this.items.reduce(
      (sum, it) => sum + it.returnedQty,
      0
    );
  }
});

SalesReturnSchema.index({ customerId: 1, returnDate: -1 });

export const SalesReturn =
  (mongoose.models.SalesReturn as mongoose.Model<ISalesReturn>) ||
  mongoose.model<ISalesReturn>("SalesReturn", SalesReturnSchema);
