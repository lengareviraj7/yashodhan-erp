import mongoose, { Schema, Types } from "mongoose";
import { nonNegativeIntValidator, positiveIntValidator } from "@/lib/db/validators";

export type SupplierPaymentMode = "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
export type SupplierPaymentStatus = "POSTED" | "REVERSED";

export interface ISupplierPaymentAllocation {
  fabricPurchaseId: Types.ObjectId;
  purchaseNumber: string;
  allocatedPaise: number;
}

export interface ISupplierProductionAllocation {
  productionReceiptId: Types.ObjectId;
  receiptNumber: string;
  allocatedPaise: number;
}

export interface ISupplierPayment {
  _id: Types.ObjectId;
  paymentNumber: string;
  supplierId: Types.ObjectId;
  supplierName: string;
  paymentDate: Date;
  amountPaise: number;
  paymentMode: SupplierPaymentMode;
  referenceNo: string;
  allocations: ISupplierPaymentAllocation[];
  productionAllocations: ISupplierProductionAllocation[];
  unallocatedPaise: number;
  isAtPurchase: boolean;
  status: SupplierPaymentStatus;
  notes: string;
  reversedAt?: Date;
  reversedBy?: Types.ObjectId;
  reversalReason?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierPaymentAllocationSchema = new Schema<ISupplierPaymentAllocation>(
  {
    fabricPurchaseId: {
      type: Schema.Types.ObjectId,
      ref: "FabricPurchase",
      required: true,
    },
    purchaseNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    allocatedPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
  },
  { _id: false }
);

const SupplierProductionAllocationSchema =
  new Schema<ISupplierProductionAllocation>(
    {
      productionReceiptId: {
        type: Schema.Types.ObjectId,
        ref: "ProductionReceipt",
        required: true,
      },
      receiptNumber: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
      },
      allocatedPaise: {
        type: Number,
        required: true,
        min: 1,
        validate: positiveIntValidator,
      },
    },
    { _id: false }
  );

const SupplierPaymentSchema = new Schema<ISupplierPayment>(
  {
    paymentNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    supplierName: { type: String, required: true, trim: true },
    paymentDate: { type: Date, required: true, index: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    paymentMode: {
      type: String,
      enum: ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"],
      required: true,
    },
    referenceNo: { type: String, trim: true, default: "" },
    allocations: { type: [SupplierPaymentAllocationSchema], default: [] },
    productionAllocations: {
      type: [SupplierProductionAllocationSchema],
      default: [],
    },
    unallocatedPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    isAtPurchase: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: ["POSTED", "REVERSED"],
      required: true,
      default: "POSTED",
      index: true,
    },
    notes: { type: String, trim: true, default: "" },
    reversedAt: { type: Date },
    reversedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reversalReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

SupplierPaymentSchema.pre("validate", function () {
  const allocated =
    (this.allocations ?? []).reduce(
      (sum, item) => sum + item.allocatedPaise,
      0
    ) +
    (this.productionAllocations ?? []).reduce(
      (sum, item) => sum + item.allocatedPaise,
      0
    );
  if (allocated > this.amountPaise) {
    throw new Error(
      "Total bill allocations cannot exceed SupplierPayment amountPaise"
    );
  }
  this.unallocatedPaise = this.amountPaise - allocated;
});

SupplierPaymentSchema.index({ supplierId: 1, paymentDate: -1 });
SupplierPaymentSchema.index({ paymentMode: 1, paymentDate: -1 });

export const SupplierPayment =
  (mongoose.models.SupplierPayment as mongoose.Model<ISupplierPayment>) ||
  mongoose.model<ISupplierPayment>("SupplierPayment", SupplierPaymentSchema);
