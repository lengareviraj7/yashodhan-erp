import mongoose, { Schema, Types } from "mongoose";
import {
  integerValidator,
  nonNegativeIntValidator,
} from "@/lib/db/validators";

export interface ICustomer {
  _id: Types.ObjectId;
  customerCode: string;
  shopName: string;
  ownerName: string;
  phone: string;
  alternatePhone: string;
  email: string;
  address: string;
  village: string;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  pincode: string;
  gstin: string;
  creditLimitPaise: number;
  paymentTermsDays: number;
  openingBalancePaise: number;
  totalInvoicedPaise: number;
  totalPaidPaise: number;
  totalReturnedPaise: number;
  outstandingBalancePaise: number;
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

const CustomerSchema = new Schema<ICustomer>(
  {
    customerCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 30,
    },
    shopName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    ownerName: { type: String, trim: true, default: "", maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    alternatePhone: { type: String, trim: true, default: "", maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, default: "" },
    address: { type: String, trim: true, default: "", maxlength: 300 },
    village: { type: String, trim: true, default: "", maxlength: 80 },
    city: { type: String, trim: true, default: "", maxlength: 80 },
    district: { type: String, trim: true, default: "", maxlength: 80 },
    state: { type: String, trim: true, default: "Maharashtra", maxlength: 80 },
    stateCode: { type: String, trim: true, default: "27", maxlength: 5 },
    pincode: { type: String, trim: true, default: "", maxlength: 12 },
    gstin: { type: String, trim: true, uppercase: true, default: "", maxlength: 20 },
    creditLimitPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    paymentTermsDays: {
      type: Number,
      required: true,
      min: 0,
      default: 15,
      validate: nonNegativeIntValidator,
    },
    openingBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    totalInvoicedPaise: {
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
    totalReturnedPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    outstandingBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    notes: { type: String, trim: true, default: "", maxlength: 500 },
    isActive: { type: Boolean, required: true, default: true },
    isDeleted: { type: Boolean, required: true, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

CustomerSchema.index({ shopName: 1, village: 1, city: 1 });
CustomerSchema.index({ village: 1 });
CustomerSchema.index({ phone: 1 });
CustomerSchema.index({ isActive: 1, isDeleted: 1, outstandingBalancePaise: -1 });

export const Customer =
  (mongoose.models.Customer as mongoose.Model<ICustomer>) ||
  mongoose.model<ICustomer>("Customer", CustomerSchema);
