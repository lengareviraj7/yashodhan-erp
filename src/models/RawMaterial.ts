import mongoose, { Schema, Types } from "mongoose";
import { gstRateValidator, nonNegativeIntValidator } from "@/lib/db/validators";

export type MaterialType = "FABRIC" | "TRIM";
export type MaterialUnit = "METER" | "KG" | "PIECE";

export interface IRawMaterial {
  _id: Types.ObjectId;
  code: string;
  name: string;
  materialType: MaterialType;
  fabricType: string;
  color: string;
  gsm?: number;
  widthInches?: number;
  unit: MaterialUnit;
  currentStock: number;
  reorderLevel: number;
  avgCostPerUnitPaise: number;
  lastPurchaseRatePaise: number;
  hsnCode: string;
  gstRate: number;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RawMaterialSchema = new Schema<IRawMaterial>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    materialType: {
      type: String,
      enum: ["FABRIC", "TRIM"],
      required: true,
      default: "FABRIC",
    },
    fabricType: { type: String, trim: true, maxlength: 80, default: "Cotton" },
    color: { type: String, trim: true, maxlength: 60, default: "" },
    gsm: { type: Number, min: 0 },
    widthInches: { type: Number, min: 0 },
    unit: {
      type: String,
      enum: ["METER", "KG", "PIECE"],
      required: true,
      default: "METER",
    },
    currentStock: {
      type: Number,
      required: true,
      default: 0,
      min: [0, "Raw material stock cannot be negative"],
    },
    reorderLevel: { type: Number, min: 0, default: 50 },
    avgCostPerUnitPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    lastPurchaseRatePaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    hsnCode: { type: String, trim: true, default: "5208", maxlength: 20 },
    gstRate: {
      type: Number,
      required: true,
      default: 5,
      validate: gstRateValidator,
    },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

RawMaterialSchema.index({ materialType: 1, isActive: 1, isDeleted: 1, name: 1 });
RawMaterialSchema.index({ currentStock: 1, reorderLevel: 1 });

export const RawMaterial =
  (mongoose.models.RawMaterial as mongoose.Model<IRawMaterial>) ||
  mongoose.model<IRawMaterial>("RawMaterial", RawMaterialSchema);
