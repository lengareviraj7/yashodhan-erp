import mongoose, { Schema, Types } from "mongoose";
import {
  integerValidator,
  nonNegativeIntValidator,
} from "@/lib/db/validators";

export type SupplierPartyType = "FABRIC_SUPPLIER" | "JOB_WORKER" | "BOTH";

export interface ISupplier {
  _id: Types.ObjectId;
  name: string;
  partyType: SupplierPartyType;
  contactPerson: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  gstin: string;
  stateCode: string;
  defaultStitchingRatePaise: number;
  openingBalancePaise: number;
  totalBilledPaise: number;
  totalPaidPaise: number;
  outstandingPayablePaise: number;
  notes: string;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierSchema = new Schema<ISupplier>(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    partyType: {
      type: String,
      enum: ["FABRIC_SUPPLIER", "JOB_WORKER", "BOTH"],
      required: true,
      default: "FABRIC_SUPPLIER",
    },
    contactPerson: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    city: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    gstin: { type: String, trim: true, uppercase: true, default: "" },
    stateCode: { type: String, trim: true, default: "27" },
    defaultStitchingRatePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    openingBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    totalBilledPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalPaidPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    outstandingPayablePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    notes: { type: String, trim: true, default: "" },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

SupplierSchema.index({ name: 1, partyType: 1 });
SupplierSchema.index({ isActive: 1, isDeleted: 1, partyType: 1 });
SupplierSchema.index({ phone: 1 });

export const Supplier =
  (mongoose.models.Supplier as mongoose.Model<ISupplier>) ||
  mongoose.model<ISupplier>("Supplier", SupplierSchema);
