import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, positiveIntValidator } from "@/lib/db/validators";

export type JobWorkStatus =
  | "DRAFT"
  | "ISSUED"
  | "IN_PROGRESS"
  | "PARTIAL_RECEIVED"
  | "COMPLETED"
  | "CANCELLED";

export type CostAllocationMethod = "EQUAL_PER_GOOD_SHIRT" | "SIZE_WEIGHTED";

export interface IJobWorkMaterialIssued {
  rawMaterialId: Types.ObjectId;
  materialCode: string;
  materialName: string;
  materialType?: "FABRIC" | "TRIM";
  color?: string;
  unit: string;
  quantityIssued: number;
  quantityReturned: number;
  costPerUnitPaise: number;
  totalCostPaise: number;
}

export interface IJobWorkTargetVariant {
  productVariantId: Types.ObjectId;
  sku: string;
  color: string;
  size: string;
  plannedQty: number;
  receivedQty: number;
  rejectedQty: number;
}

export interface IJobWorkOrder {
  _id: Types.ObjectId;
  challanNumber: string;
  jobWorkerId: Types.ObjectId;
  jobWorkerName: string;
  productStyleId: Types.ObjectId;
  styleCode: string;
  productName: string;
  primaryColor: string;
  orderDate?: Date;
  issueDate: Date;
  dispatchDate?: Date;
  expectedReturnDate?: Date;
  rawMaterialsIssued: IJobWorkMaterialIssued[];
  accessoriesSummary: string;
  accessoriesCostPaise: number;
  targetVariants: IJobWorkTargetVariant[];
  totalPlannedPieces: number;
  totalReceivedPieces: number;
  totalRejectedPieces: number;
  agreedStitchingRatePerPiecePaise: number;
  estimatedFabricCostPaise: number;
  allocatedFabricCostPaise: number;
  allocatedAccessoriesCostPaise: number;
  allocatedMaterialCostPaise: number;
  totalReturnedValuePaise: number;
  totalStitchingBilledPaise: number;
  totalExtraExpensePaise: number;
  totalBatchProductionCostPaise: number;
  costAllocationMethod: CostAllocationMethod;
  status: JobWorkStatus;
  instructions: string;
  notes: string;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelReason?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const JobWorkMaterialIssuedSchema = new Schema<IJobWorkMaterialIssued>(
  {
    rawMaterialId: {
      type: Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
    },
    materialCode: { type: String, required: true, trim: true, uppercase: true },
    materialName: { type: String, required: true, trim: true },
    materialType: { type: String, enum: ["FABRIC", "TRIM"], default: "FABRIC" },
    color: { type: String, trim: true, default: "" },
    unit: { type: String, required: true, trim: true },
    quantityIssued: { type: Number, required: true, min: 0.001 },
    quantityReturned: { type: Number, required: true, min: 0, default: 0 },
    costPerUnitPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalCostPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const JobWorkTargetVariantSchema = new Schema<IJobWorkTargetVariant>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      required: true,
    },
    sku: { type: String, required: true, trim: true, uppercase: true },
    color: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true, uppercase: true },
    plannedQty: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    receivedQty: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    rejectedQty: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const JobWorkOrderSchema = new Schema<IJobWorkOrder>(
  {
    challanNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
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
    styleCode: { type: String, required: true, trim: true, uppercase: true },
    productName: { type: String, required: true, trim: true },
    primaryColor: { type: String, trim: true, default: "" },
    orderDate: { type: Date },
    issueDate: { type: Date, required: true, index: true },
    dispatchDate: { type: Date },
    expectedReturnDate: { type: Date },
    rawMaterialsIssued: {
      type: [JobWorkMaterialIssuedSchema],
      required: true,
      default: [],
    },
    accessoriesSummary: { type: String, trim: true, default: "", maxlength: 400 },
    accessoriesCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    targetVariants: {
      type: [JobWorkTargetVariantSchema],
      required: true,
      validate: {
        validator: (arr: IJobWorkTargetVariant[]) =>
          Array.isArray(arr) && arr.length > 0,
        message: "At least one target product variant is required",
      },
    },
    totalPlannedPieces: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    totalReceivedPieces: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalRejectedPieces: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    agreedStitchingRatePerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    estimatedFabricCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    allocatedFabricCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    allocatedAccessoriesCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    allocatedMaterialCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalReturnedValuePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalStitchingBilledPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalExtraExpensePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    totalBatchProductionCostPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    costAllocationMethod: {
      type: String,
      enum: ["EQUAL_PER_GOOD_SHIRT", "SIZE_WEIGHTED"],
      required: true,
      default: "EQUAL_PER_GOOD_SHIRT",
    },
    status: {
      type: String,
      enum: [
        "DRAFT",
        "ISSUED",
        "IN_PROGRESS",
        "PARTIAL_RECEIVED",
        "COMPLETED",
        "CANCELLED",
      ],
      required: true,
      default: "ISSUED",
      index: true,
    },
    instructions: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    cancelReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

JobWorkOrderSchema.pre("validate", function () {
  if (
    this.status !== "DRAFT" &&
    (!Array.isArray(this.rawMaterialsIssued) ||
      this.rawMaterialsIssued.length === 0)
  ) {
    throw new Error(
      "At least one raw material must be issued before dispatching JobWorkOrder"
    );
  }
  if (Array.isArray(this.targetVariants) && this.targetVariants.length > 0) {
    this.totalPlannedPieces = this.targetVariants.reduce(
      (sum, item) => sum + item.plannedQty,
      0
    );
    this.totalReceivedPieces = this.targetVariants.reduce(
      (sum, item) => sum + (item.receivedQty ?? 0),
      0
    );
    this.totalRejectedPieces = this.targetVariants.reduce(
      (sum, item) => sum + (item.rejectedQty ?? 0),
      0
    );
  }
  if (
    Array.isArray(this.rawMaterialsIssued) &&
    this.rawMaterialsIssued.length > 0
  ) {
    this.estimatedFabricCostPaise = this.rawMaterialsIssued.reduce(
      (sum, mat) => sum + (mat.totalCostPaise ?? 0),
      0
    );
  }
});

JobWorkOrderSchema.index({ jobWorkerId: 1, status: 1, issueDate: -1 });
JobWorkOrderSchema.index({ productStyleId: 1, status: 1 });

export const JobWorkOrder =
  (mongoose.models.JobWorkOrder as mongoose.Model<IJobWorkOrder>) ||
  mongoose.model<IJobWorkOrder>("JobWorkOrder", JobWorkOrderSchema);
