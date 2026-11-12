import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, PAYMENT_MODES } from "@/lib/db/validators";
import type { CostAllocationMethod } from "@/models/JobWorkOrder";

export type ProductionReceiptStatus = "POSTED" | "CANCELLED";

export interface IProductionUnusedReturn {
  rawMaterialId: Types.ObjectId;
  materialCode: string;
  materialName: string;
  unit: string;
  quantityReturned: number;
  unitCostPaise: number;
  totalValuePaise: number;
}

export interface IProductionReceiptItem {
  productVariantId: Types.ObjectId;
  sku: string;
  color: string;
  size: string;
  acceptedQty: number;
  rejectedQty: number;
  fabricCostPerPiecePaise: number;
  stitchingRatePerPiecePaise: number;
  overheadCostPerPiecePaise: number;
  unitCostPaise: number;
}

export interface IProductionReceipt {
  _id: Types.ObjectId;
  receiptNumber: string;
  jobWorkOrderId: Types.ObjectId;
  challanNumber: string;
  jobWorkerId: Types.ObjectId;
  jobWorkerName: string;
  productStyleId: Types.ObjectId;
  receiptDate: Date;
  items: IProductionReceiptItem[];
  totalAcceptedPieces: number;
  totalRejectedPieces: number;
  fabricConsumedCostPaise: number;
  accessoriesCostPaise: number;
  stitchingChargePaise: number;
  packagingCostPaise: number;
  transportCostPaise: number;
  otherFinishingCostPaise: number;
  totalBatchCostPaise: number;
  allocatedCostPerGoodShirtPaise: number;
  allocationMethod: CostAllocationMethod;
  wastageQuantity: number;
  wastageNotes: string;
  unusedMaterialsReturned: IProductionUnusedReturn[];
  totalReturnedMaterialValuePaise: number;
  totalPayablePaise: number;
  paidAmountPaise: number;
  balancePayablePaise: number;
  paymentMode: (typeof PAYMENT_MODES)[number];
  paymentReferenceNo: string;
  status: ProductionReceiptStatus;
  notes: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductionUnusedReturnSchema = new Schema<IProductionUnusedReturn>(
  {
    rawMaterialId: {
      type: Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
    },
    materialCode: { type: String, required: true, trim: true, uppercase: true },
    materialName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    quantityReturned: { type: Number, required: true, min: 0.001 },
    unitCostPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalValuePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const ProductionReceiptItemSchema = new Schema<IProductionReceiptItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      required: true,
    },
    sku: { type: String, required: true, trim: true, uppercase: true },
    color: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true, uppercase: true },
    acceptedQty: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    rejectedQty: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    fabricCostPerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    stitchingRatePerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    overheadCostPerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    unitCostPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const ProductionReceiptSchema = new Schema<IProductionReceipt>(
  {
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    jobWorkOrderId: {
      type: Schema.Types.ObjectId,
      ref: "JobWorkOrder",
      required: true,
      index: true,
    },
    challanNumber: { type: String, required: true, trim: true, uppercase: true },
    jobWorkerId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    jobWorkerName: { type: String, required: true, trim: true },
    productStyleId: {
      type: Schema.Types.ObjectId,
      ref: "ProductStyle",
      required: true,
      index: true,
    },
    receiptDate: { type: Date, required: true, index: true },
    items: {
      type: [ProductionReceiptItemSchema],
      required: true,
      validate: {
        validator: (arr: IProductionReceiptItem[]) =>
          Array.isArray(arr) && arr.length > 0,
        message: "ProductionReceipt requires at least one variant item",
      },
    },
    totalAcceptedPieces: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalRejectedPieces: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    fabricConsumedCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    accessoriesCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    stitchingChargePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    packagingCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    transportCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    otherFinishingCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalBatchCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    allocatedCostPerGoodShirtPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    allocationMethod: {
      type: String,
      enum: ["EQUAL_PER_GOOD_SHIRT", "SIZE_WEIGHTED"],
      required: true,
      default: "EQUAL_PER_GOOD_SHIRT",
    },
    wastageQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    wastageNotes: { type: String, trim: true, default: "" },
    unusedMaterialsReturned: {
      type: [ProductionUnusedReturnSchema],
      default: [],
    },
    totalReturnedMaterialValuePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalPayablePaise: {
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
    balancePayablePaise: {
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
    paymentReferenceNo: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["POSTED", "CANCELLED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    notes: { type: String, trim: true, default: "" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

ProductionReceiptSchema.pre("validate", function () {
  if (Array.isArray(this.items) && this.items.length > 0) {
    this.totalAcceptedPieces = this.items.reduce(
      (sum, item) => sum + item.acceptedQty,
      0
    );
    this.totalRejectedPieces = this.items.reduce(
      (sum, item) => sum + (item.rejectedQty ?? 0),
      0
    );
    if (this.totalAcceptedPieces + this.totalRejectedPieces <= 0) {
      throw new Error(
        "ProductionReceipt must contain at least one accepted or rejected garment"
      );
    }
  }
  if (this.isNew && (!this.balancePayablePaise || this.balancePayablePaise === 0)) {
    this.balancePayablePaise = Math.max(
      0,
      (this.totalPayablePaise ?? 0) - (this.paidAmountPaise ?? 0)
    );
  }
});

ProductionReceiptSchema.index({ jobWorkOrderId: 1, receiptDate: -1 });
ProductionReceiptSchema.index({ jobWorkerId: 1, receiptDate: -1 });

export const ProductionReceipt =
  (mongoose.models.ProductionReceipt as mongoose.Model<IProductionReceipt>) ||
  mongoose.model<IProductionReceipt>(
    "ProductionReceipt",
    ProductionReceiptSchema
  );
