import mongoose, { Schema, Types } from "mongoose";
import {
  gstRateValidator,
  integerValidator,
  nonNegativeIntValidator,
  PAYMENT_MODES,
} from "@/lib/db/validators";

export type FabricPurchaseStatus = "POSTED" | "CANCELLED";

export interface IFabricPurchaseItem {
  rawMaterialId: Types.ObjectId;
  code: string;
  materialName: string;
  color: string;
  unit: string;
  hsnCode: string;
  quantity: number;
  ratePerUnitPaise: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstAmountPaise: number;
  sgstAmountPaise: number;
  igstAmountPaise: number;
  lineTotalPaise: number;
}

export interface IFabricPurchase {
  _id: Types.ObjectId;
  purchaseNumber: string;
  supplierId: Types.ObjectId;
  supplierName: string;
  supplierInvoiceNo: string;
  purchaseDate: Date;
  isInterState: boolean;
  items: IFabricPurchaseItem[];
  subtotalTaxablePaise: number;
  discountPaise: number;
  otherChargesPaise: number;
  otherChargesLabel: string;
  totalGstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  paidAmountPaise: number;
  paymentMode: (typeof PAYMENT_MODES)[number];
  balancePayablePaise: number;
  status: FabricPurchaseStatus;
  notes: string;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelReason?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const FabricPurchaseItemSchema = new Schema<IFabricPurchaseItem>(
  {
    rawMaterialId: {
      type: Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
    },
    code: { type: String, required: true, trim: true, uppercase: true },
    materialName: { type: String, required: true, trim: true },
    color: { type: String, default: "", trim: true },
    unit: { type: String, required: true, trim: true },
    hsnCode: { type: String, default: "5208", trim: true },
    quantity: { type: Number, required: true, min: 0.001 },
    ratePerUnitPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    gstRate: {
      type: Number,
      required: true,
      validate: gstRateValidator,
    },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    cgstAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    sgstAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    igstAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const FabricPurchaseSchema = new Schema<IFabricPurchase>(
  {
    purchaseNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    supplierName: { type: String, required: true, trim: true },
    supplierInvoiceNo: { type: String, trim: true, default: "" },
    purchaseDate: { type: Date, required: true, index: true },
    isInterState: { type: Boolean, default: false },
    items: {
      type: [FabricPurchaseItemSchema],
      required: true,
      validate: {
        validator: (items: IFabricPurchaseItem[]) =>
          Array.isArray(items) && items.length > 0,
        message: "FabricPurchase requires at least one item",
      },
    },
    subtotalTaxablePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    discountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    otherChargesPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    otherChargesLabel: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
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
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    paidAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    paymentMode: {
      type: String,
      enum: PAYMENT_MODES,
      required: true,
      default: "CREDIT",
    },
    balancePayablePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    status: {
      type: String,
      enum: ["POSTED", "CANCELLED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    notes: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    cancelReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

FabricPurchaseSchema.index({ supplierId: 1, purchaseDate: -1 });
FabricPurchaseSchema.index({ status: 1, purchaseDate: -1 });

export const FabricPurchase =
  (mongoose.models.FabricPurchase as mongoose.Model<IFabricPurchase>) ||
  mongoose.model<IFabricPurchase>("FabricPurchase", FabricPurchaseSchema);
