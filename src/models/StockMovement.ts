import mongoose, { Schema, Types } from "mongoose";
import {
  integerValidator,
  nonNegativeIntValidator,
  nonZeroNumberValidator,
} from "@/lib/db/validators";

export type StockItemType = "RAW_MATERIAL" | "FINISHED_GOOD";
export type StockBucketType = "SELLABLE" | "DEFECTIVE";
export type StockMovementType =
  | "PURCHASE_IN"
  | "JOB_ISSUE"
  | "JOB_RETURN"
  | "JOB_RECEIVE"
  | "JOB_DEFECTIVE"
  | "SALE_OUT"
  | "SALES_RETURN"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT"
  | "OPENING_STOCK";

export type StockReferenceType =
  | "FABRIC_PURCHASE"
  | "JOB_WORK_ORDER"
  | "PRODUCTION_RECEIPT"
  | "SALES_INVOICE"
  | "SALES_RETURN"
  | "STOCK_ADJUSTMENT"
  | "OPENING_BALANCE";

export interface IStockMovement {
  _id: Types.ObjectId;
  itemType: StockItemType;
  stockBucket: StockBucketType;
  rawMaterialId?: Types.ObjectId;
  productStyleId?: Types.ObjectId;
  productVariantId?: Types.ObjectId;
  color?: string;
  size?: string;
  skuLabel: string;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  unit: "METER" | "KG" | "PIECE";
  unitCostPaise: number;
  totalValuePaise: number;
  referenceType: StockReferenceType;
  referenceId?: Types.ObjectId;
  referenceNumber?: string;
  notes: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const StockMovementSchema = new Schema<IStockMovement>(
  {
    itemType: {
      type: String,
      enum: ["RAW_MATERIAL", "FINISHED_GOOD"],
      required: true,
      index: true,
    },
    stockBucket: {
      type: String,
      enum: ["SELLABLE", "DEFECTIVE"],
      required: true,
      default: "SELLABLE",
      index: true,
    },
    rawMaterialId: {
      type: Schema.Types.ObjectId,
      ref: "RawMaterial",
      index: true,
    },
    productStyleId: {
      type: Schema.Types.ObjectId,
      ref: "ProductStyle",
      index: true,
    },
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      index: true,
    },
    color: { type: String, trim: true },
    size: { type: String, trim: true, uppercase: true },
    skuLabel: { type: String, required: true, trim: true },
    movementType: {
      type: String,
      enum: [
        "PURCHASE_IN",
        "JOB_ISSUE",
        "JOB_RETURN",
        "JOB_RECEIVE",
        "JOB_DEFECTIVE",
        "SALE_OUT",
        "SALES_RETURN",
        "ADJUSTMENT_IN",
        "ADJUSTMENT_OUT",
        "OPENING_STOCK",
      ],
      required: true,
      index: true,
    },
    quantityDelta: {
      type: Number,
      required: true,
      validate: nonZeroNumberValidator,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: [0, "Stock balance after movement cannot be negative"],
    },
    unit: {
      type: String,
      enum: ["METER", "KG", "PIECE"],
      required: true,
      default: "PIECE",
    },
    unitCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalValuePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    referenceType: {
      type: String,
      enum: [
        "FABRIC_PURCHASE",
        "JOB_WORK_ORDER",
        "PRODUCTION_RECEIPT",
        "SALES_INVOICE",
        "SALES_RETURN",
        "STOCK_ADJUSTMENT",
        "OPENING_BALANCE",
      ],
      required: true,
    },
    referenceId: { type: Schema.Types.ObjectId },
    referenceNumber: { type: String, index: true },
    notes: { type: String, default: "" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  {
    timestamps: true,
  }
);

StockMovementSchema.pre("validate", function () {
  if (this.itemType === "RAW_MATERIAL") {
    if (!this.rawMaterialId) {
      throw new Error("rawMaterialId is required for RAW_MATERIAL StockMovement");
    }
  } else if (this.itemType === "FINISHED_GOOD") {
    if (!this.productVariantId || !this.size) {
      throw new Error(
        "productVariantId and size are required for FINISHED_GOOD StockMovement"
      );
    }
    if (!Number.isInteger(this.quantityDelta)) {
      throw new Error(
        "FINISHED_GOOD StockMovement quantityDelta must be an integer piece count"
      );
    }
    if (!Number.isInteger(this.balanceAfter)) {
      throw new Error(
        "FINISHED_GOOD StockMovement balanceAfter must be an integer piece count"
      );
    }
  }
});

StockMovementSchema.index({ createdAt: -1 });
StockMovementSchema.index({ productVariantId: 1, size: 1, createdAt: -1 });
StockMovementSchema.index({ productStyleId: 1, createdAt: -1 });
StockMovementSchema.index({ rawMaterialId: 1, createdAt: -1 });
StockMovementSchema.index({ referenceType: 1, referenceNumber: 1 });

export const StockMovement =
  (mongoose.models.StockMovement as mongoose.Model<IStockMovement>) ||
  mongoose.model<IStockMovement>("StockMovement", StockMovementSchema);
