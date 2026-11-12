import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, positiveIntValidator } from "@/lib/db/validators";

export type SizeSetDiscountType = "NONE" | "FIXED" | "PERCENT";

export interface ISizeSetItem {
  productVariantId: Types.ObjectId;
  size: string;
  qty: number;
}

export interface ISizeSet {
  _id: Types.ObjectId;
  setName: string;
  setCode: string;
  productStyleId: Types.ObjectId;
  color: string;
  items: ISizeSetItem[];
  totalShirtsPerSet: number;
  discountType: SizeSetDiscountType;
  discountPaise: number;
  discountPercentBps: number;
  isDefault: boolean;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SizeSetItemSchema = new Schema<ISizeSetItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      required: true,
    },
    size: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 16,
    },
    qty: {
      type: Number,
      required: true,
      min: [1, "Quantity per size must be at least 1"],
      validate: positiveIntValidator,
    },
  },
  { _id: false }
);

const SizeSetSchema = new Schema<ISizeSet>(
  {
    setName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    setCode: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 40,
      default: "",
    },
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
    items: {
      type: [SizeSetItemSchema],
      required: true,
      validate: {
        validator: (items: ISizeSetItem[]) =>
          Array.isArray(items) && items.length > 0,
        message: "SizeSet must contain at least one size quantity entry",
      },
    },
    totalShirtsPerSet: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    discountType: {
      type: String,
      enum: ["NONE", "FIXED", "PERCENT"],
      required: true,
      default: "NONE",
    },
    discountPaise: {
      type: Number,
      required: true,
      default: 0,
      min: [0, "Discount amount cannot be negative"],
      validate: nonNegativeIntValidator,
    },
    discountPercentBps: {
      type: Number,
      required: true,
      default: 0,
      min: [0, "Discount percentage cannot be negative"],
      max: [10000, "Discount percentage cannot exceed 100%"],
      validate: nonNegativeIntValidator,
    },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, required: true, default: true },
    isDeleted: { type: Boolean, required: true, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

SizeSetSchema.pre("validate", function () {
  if (!Array.isArray(this.items) || this.items.length === 0) {
    throw new Error("SizeSet must contain at least one size quantity entry");
  }

  const seenSizes = new Set<string>();
  const seenVariantIds = new Set<string>();
  let total = 0;

  for (const item of this.items) {
    const normalizedSize = item.size.trim().toUpperCase();
    const variantKey = item.productVariantId?.toString();

    if (seenSizes.has(normalizedSize)) {
      throw new Error(`Duplicate size "${normalizedSize}" inside SizeSet`);
    }
    if (variantKey && seenVariantIds.has(variantKey)) {
      throw new Error(`Duplicate productVariantId "${variantKey}" inside SizeSet`);
    }
    seenSizes.add(normalizedSize);
    if (variantKey) seenVariantIds.add(variantKey);

    total += item.qty;
  }

  this.totalShirtsPerSet = total;

  if (this.discountType === "NONE") {
    this.discountPaise = 0;
    this.discountPercentBps = 0;
  } else if (this.discountType === "FIXED") {
    this.discountPercentBps = 0;
  } else if (this.discountType === "PERCENT") {
    this.discountPaise = 0;
  }
});

SizeSetSchema.index(
  { productStyleId: 1, color: 1, setName: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);
SizeSetSchema.index({ productStyleId: 1, color: 1, isActive: 1, isDeleted: 1 });
SizeSetSchema.index({ "items.productVariantId": 1 });

export const SizeSet =
  (mongoose.models.SizeSet as mongoose.Model<ISizeSet>) ||
  mongoose.model<ISizeSet>("SizeSet", SizeSetSchema);
