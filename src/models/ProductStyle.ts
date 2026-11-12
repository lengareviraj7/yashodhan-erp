import mongoose, { Schema, Types } from "mongoose";
import { gstRateValidator } from "@/lib/db/validators";

export type ProductStyleStatus = "ACTIVE" | "INACTIVE" | "DISCONTINUED" | "ARCHIVED";
export type ShirtSleeveType = string;
export type ShirtFitType = string;

export interface IProductStyle {
  _id: Types.ObjectId;
  name: string;
  styleCode: string;
  category: string;
  fabricType: string;
  sleeveType: ShirtSleeveType;
  fitType: ShirtFitType;
  description: string;
  referenceImageUrl: string;
  hsnCode: string;
  gstRate: number;
  status: ProductStyleStatus;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ProductStyleSchema = new Schema<IProductStyle>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    styleCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      default: "Formal",
    },
    fabricType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: "Cotton",
    },
    sleeveType: {
      type: String,
      trim: true,
      required: true,
      maxlength: 60,
      default: "FULL_SLEEVE",
    },
    fitType: {
      type: String,
      trim: true,
      required: true,
      maxlength: 60,
      default: "REGULAR_FIT",
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    referenceImageUrl: {
      type: String,
      trim: true,
      maxlength: 200000,
      default: "",
    },
    hsnCode: {
      type: String,
      trim: true,
      maxlength: 20,
      default: "6205",
    },
    gstRate: {
      type: Number,
      required: true,
      default: 5,
      validate: gstRateValidator,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE", "DISCONTINUED", "ARCHIVED"],
      required: true,
      default: "ACTIVE",
    },
    isDeleted: { type: Boolean, required: true, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

ProductStyleSchema.index({ status: 1, isDeleted: 1, name: 1 });
ProductStyleSchema.index({ fabricType: 1, category: 1 });

export const ProductStyle =
  (mongoose.models.ProductStyle as mongoose.Model<IProductStyle>) ||
  mongoose.model<IProductStyle>("ProductStyle", ProductStyleSchema);
