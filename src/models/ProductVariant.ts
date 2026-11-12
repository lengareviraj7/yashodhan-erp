import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator } from "@/lib/db/validators";

export interface IProductVariant {
  _id: Types.ObjectId;
  productStyleId: Types.ObjectId;
  color: string;
  size: string;
  sku: string;
  costPricePaise: number;
  wholesaleRatePaise: number;
  mrpPaise: number;
  currentStock: number;
  defectiveStock: number;
  minStockLevel: number;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ProductVariantSchema = new Schema<IProductVariant>(
  {
    productStyleId: {
      type: Schema.Types.ObjectId,
      ref: "ProductStyle",
      required: true,
      index: true,
    },
    color: {
      type: String,
      required: true,
      trim: true,
      maxlength: 50,
    },
    size: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 16,
    },
    sku: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    costPricePaise: {
      type: Number,
      required: true,
      min: [0, "Cost price cannot be negative"],
      validate: nonNegativeIntValidator,
    },
    wholesaleRatePaise: {
      type: Number,
      required: true,
      min: [0, "Wholesale selling rate cannot be negative"],
      validate: nonNegativeIntValidator,
    },
    mrpPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    currentStock: {
      type: Number,
      required: true,
      default: 0,
      min: [0, "Product variant stock cannot be negative"],
      validate: nonNegativeIntValidator,
    },
    defectiveStock: {
      type: Number,
      required: true,
      default: 0,
      min: [0, "Defective stock cannot be negative"],
      validate: nonNegativeIntValidator,
    },
    minStockLevel: {
      type: Number,
      required: true,
      default: 10,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isDeleted: { type: Boolean, required: true, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

ProductVariantSchema.index(
  { productStyleId: 1, color: 1, size: 1 },
  { unique: true }
);
ProductVariantSchema.index({ productStyleId: 1, isActive: 1, isDeleted: 1 });
ProductVariantSchema.index({ currentStock: 1, minStockLevel: 1 });

export const ProductVariant =
  (mongoose.models.ProductVariant as mongoose.Model<IProductVariant>) ||
  mongoose.model<IProductVariant>("ProductVariant", ProductVariantSchema);
