import mongoose, { Schema, Types } from "mongoose";
import { integerValidator, nonNegativeIntValidator } from "@/lib/db/validators";

export type DataImportScope =
  | "ONBOARDING_WIZARD"
  | "PRODUCTS"
  | "SIZE_SETS"
  | "RAW_MATERIALS"
  | "CUSTOMERS"
  | "SUPPLIERS"
  | "MULTI";

export type DataImportSourceMode = "WIZARD" | "STANDALONE_IMPORT";
export type DataImportStatus = "COMPLETED" | "FAILED";

export interface IDataImportBatchSummary {
  stylesCreated: number;
  variantsCreated: number;
  sizeSetsCreated: number;
  rawMaterialsCreated: number;
  customersCreated: number;
  suppliersCreated: number;
  totalOpeningPieces: number;
  totalOpeningMetres: number;
  totalCustomerOpeningBalancePaise: number;
  totalSupplierOpeningPayablePaise: number;
  totalStockMovements: number;
}

export interface IDataImportBatch {
  _id: Types.ObjectId;
  batchNumber: string;
  importScope: DataImportScope;
  sourceMode: DataImportSourceMode;
  status: DataImportStatus;
  fileNames: {
    products?: string;
    rawMaterials?: string;
    customers?: string;
    suppliers?: string;
  };
  summary: IDataImportBatchSummary;
  validationWarnings: string[];
  notes: string;
  importedBy: Types.ObjectId;
  importedByName: string;
  completedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DataImportBatchSummarySchema = new Schema<IDataImportBatchSummary>(
  {
    stylesCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    variantsCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    sizeSetsCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    rawMaterialsCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    customersCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    suppliersCreated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalOpeningPieces: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalOpeningMetres: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    totalCustomerOpeningBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    totalSupplierOpeningPayablePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    totalStockMovements: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const DataImportBatchSchema = new Schema<IDataImportBatch>(
  {
    batchNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    importScope: {
      type: String,
      enum: [
        "ONBOARDING_WIZARD",
        "PRODUCTS",
        "SIZE_SETS",
        "RAW_MATERIALS",
        "CUSTOMERS",
        "SUPPLIERS",
        "MULTI",
      ],
      required: true,
      default: "ONBOARDING_WIZARD",
    },
    sourceMode: {
      type: String,
      enum: ["WIZARD", "STANDALONE_IMPORT"],
      required: true,
      default: "WIZARD",
    },
    status: {
      type: String,
      enum: ["COMPLETED", "FAILED"],
      required: true,
      default: "COMPLETED",
    },
    fileNames: {
      products: { type: String, trim: true, default: "" },
      rawMaterials: { type: String, trim: true, default: "" },
      customers: { type: String, trim: true, default: "" },
      suppliers: { type: String, trim: true, default: "" },
    },
    summary: {
      type: DataImportBatchSummarySchema,
      required: true,
    },
    validationWarnings: {
      type: [String],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    importedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    importedByName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    completedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
  },
  { timestamps: true }
);

DataImportBatchSchema.index({ completedAt: -1 });
DataImportBatchSchema.index({ importScope: 1, completedAt: -1 });

export const DataImportBatch =
  (mongoose.models.DataImportBatch as mongoose.Model<IDataImportBatch>) ||
  mongoose.model<IDataImportBatch>("DataImportBatch", DataImportBatchSchema);
