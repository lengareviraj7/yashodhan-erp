import mongoose, { Schema, Types } from "mongoose";
import {
  gstRateValidator,
  integerValidator,
  nonNegativeIntValidator,
  positiveIntValidator,
} from "@/lib/db/validators";

export type SalesPaymentMode =
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER"
  | "CHEQUE"
  | "CREDIT"
  | "MIXED";
export type SalesPaymentStatus = "UNPAID" | "PARTIAL" | "PAID";
export type SalesInvoiceStatus = "ISSUED" | "CANCELLED";

export interface ISalesInvoiceSetVariantBreakdown {
  productVariantId: Types.ObjectId;
  sku: string;
  size: string;
  qtyPerSet: number;
  totalQty: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
}

export interface ISalesInvoiceSellerSnapshot {
  companyName: string;
  businessCategory: string;
  tagline: string;
  logoUrl: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  gstin: string;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  termsAndConditions: string;
  returnPolicy: string;
}

export interface ISalesInvoiceSetLine {
  sizeSetId: Types.ObjectId;
  setCode?: string;
  productStyleId: Types.ObjectId;
  styleCode: string;
  productName: string;
  category?: string;
  hsnCode?: string;
  color: string;
  setName: string;
  setCount: number;
  piecesPerSet: number;
  totalPieces: number;
  setRatePaise: number;
  grossAmountPaise?: number;
  lineDiscountPaise?: number;
  discountPaise?: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  variantBreakdown: ISalesInvoiceSetVariantBreakdown[];
}

export interface ISalesInvoiceLooseLine {
  productVariantId: Types.ObjectId;
  productStyleId: Types.ObjectId;
  sku: string;
  styleCode: string;
  productName: string;
  category?: string;
  hsnCode?: string;
  color: string;
  size: string;
  quantity: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
  grossAmountPaise?: number;
  lineDiscountPaise?: number;
  discountPaise?: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface ISalesInvoice {
  _id: Types.ObjectId;
  invoiceNumber: string;
  customerId: Types.ObjectId;
  customerCode?: string;
  customerName: string;
  customerOwnerName?: string;
  customerPhone: string;
  customerGstin: string;
  customerVillage?: string;
  customerCity: string;
  customerDistrict?: string;
  customerAddress?: string;
  customerState?: string;
  customerStateCode?: string;
  sellerSnapshot?: ISalesInvoiceSellerSnapshot;
  invoiceDate: Date;
  dueDate?: Date;
  place?: string;
  isInterState: boolean;
  gstEnabled?: boolean;
  taxMode?: "EXCLUSIVE" | "INCLUSIVE";
  sizeSetLines: ISalesInvoiceSetLine[];
  looseLines: ISalesInvoiceLooseLine[];
  totalPieces: number;
  grossAmountPaise?: number;
  subtotalTaxablePaise: number;
  lineDiscountTotalPaise?: number;
  billDiscountPaise?: number;
  discountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  totalCogsPaise: number;
  paidAmountPaise: number;
  returnedAmountPaise: number;
  balanceDuePaise: number;
  paymentMode: SalesPaymentMode;
  paymentReferenceNo?: string;
  paymentReceiptId?: Types.ObjectId;
  idempotencyKey?: string;
  paymentStatus: SalesPaymentStatus;
  status: SalesInvoiceStatus;
  notes: string;
  receivedBy?: string;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelReason?: string;
  publicToken?: string;
  publicTokenExpiresAt?: Date;
  publicTokenRevokedAt?: Date;
  publicTokenCreatedAt?: Date;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const SalesInvoiceSetVariantBreakdownSchema =
  new Schema<ISalesInvoiceSetVariantBreakdown>(
    {
      productVariantId: {
        type: Schema.Types.ObjectId,
        ref: "ProductVariant",
        required: true,
      },
      sku: { type: String, required: true, trim: true, uppercase: true },
      size: { type: String, required: true, trim: true, uppercase: true },
      qtyPerSet: { type: Number, required: true, min: 1, validate: positiveIntValidator },
      totalQty: { type: Number, required: true, min: 1, validate: positiveIntValidator },
      ratePerPiecePaise: {
        type: Number,
        required: true,
        min: 0,
        validate: nonNegativeIntValidator,
      },
      costPerPiecePaise: {
        type: Number,
        required: true,
        min: 0,
        validate: nonNegativeIntValidator,
      },
    },
    { _id: false }
  );

const SalesInvoiceSetLineSchema = new Schema<ISalesInvoiceSetLine>(
  {
    sizeSetId: { type: Schema.Types.ObjectId, ref: "SizeSet", required: true },
    setCode: { type: String, trim: true, uppercase: true, default: "" },
    productStyleId: {
      type: Schema.Types.ObjectId,
      ref: "ProductStyle",
      required: true,
    },
    styleCode: { type: String, required: true, trim: true, uppercase: true },
    productName: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "" },
    hsnCode: { type: String, trim: true, default: "6205" },
    color: { type: String, required: true, trim: true },
    setName: { type: String, required: true, trim: true },
    setCount: { type: Number, required: true, min: 1, validate: positiveIntValidator },
    piecesPerSet: {
      type: Number,
      required: true,
      min: 1,
      validate: positiveIntValidator,
    },
    totalPieces: { type: Number, required: true, min: 1, validate: positiveIntValidator },
    setRatePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    grossAmountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    lineDiscountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    discountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    gstRate: { type: Number, required: true, validate: gstRateValidator },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    cgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    sgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    igstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    variantBreakdown: { type: [SalesInvoiceSetVariantBreakdownSchema], required: true },
  },
  { _id: false }
);

const SalesInvoiceLooseLineSchema = new Schema<ISalesInvoiceLooseLine>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      required: true,
    },
    productStyleId: {
      type: Schema.Types.ObjectId,
      ref: "ProductStyle",
      required: true,
    },
    sku: { type: String, required: true, trim: true, uppercase: true },
    styleCode: { type: String, required: true, trim: true, uppercase: true },
    productName: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "" },
    hsnCode: { type: String, trim: true, default: "6205" },
    color: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true, uppercase: true },
    quantity: { type: Number, required: true, min: 1, validate: positiveIntValidator },
    ratePerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    costPerPiecePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    grossAmountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    lineDiscountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    discountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    gstRate: { type: Number, required: true, validate: gstRateValidator },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    cgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    sgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    igstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { _id: false }
);

const SalesInvoiceSellerSnapshotSchema =
  new Schema<ISalesInvoiceSellerSnapshot>(
    {
      companyName: { type: String, trim: true, default: "" },
      businessCategory: { type: String, trim: true, default: "" },
      tagline: { type: String, trim: true, default: "" },
      logoUrl: { type: String, trim: true, default: "" },
      ownerName: { type: String, trim: true, default: "" },
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, default: "" },
      address: { type: String, trim: true, default: "" },
      city: { type: String, trim: true, default: "" },
      state: { type: String, trim: true, default: "" },
      stateCode: { type: String, trim: true, default: "" },
      gstin: { type: String, trim: true, uppercase: true, default: "" },
      upiId: { type: String, trim: true, default: "" },
      upiName: { type: String, trim: true, default: "" },
      bankName: { type: String, trim: true, default: "" },
      bankAccountNo: { type: String, trim: true, default: "" },
      bankIfsc: { type: String, trim: true, uppercase: true, default: "" },
      termsAndConditions: { type: String, trim: true, default: "" },
      returnPolicy: { type: String, trim: true, default: "" },
    },
    { _id: false }
  );

const SalesInvoiceSchema = new Schema<ISalesInvoice>(
  {
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    customerCode: { type: String, trim: true, uppercase: true, default: "" },
    customerName: { type: String, required: true, trim: true },
    customerOwnerName: { type: String, trim: true, default: "" },
    customerPhone: { type: String, trim: true, default: "" },
    customerGstin: { type: String, trim: true, uppercase: true, default: "" },
    customerVillage: { type: String, trim: true, default: "" },
    customerCity: { type: String, trim: true, default: "" },
    customerDistrict: { type: String, trim: true, default: "" },
    customerAddress: { type: String, trim: true, default: "" },
    customerState: { type: String, trim: true, default: "" },
    customerStateCode: { type: String, trim: true, default: "" },
    sellerSnapshot: { type: SalesInvoiceSellerSnapshotSchema },
    invoiceDate: { type: Date, required: true, index: true },
    dueDate: { type: Date, index: true },
    place: { type: String, trim: true, default: "", maxlength: 120 },
    isInterState: { type: Boolean, default: false },
    gstEnabled: { type: Boolean, default: true },
    taxMode: {
      type: String,
      enum: ["EXCLUSIVE", "INCLUSIVE"],
      default: "EXCLUSIVE",
    },
    sizeSetLines: { type: [SalesInvoiceSetLineSchema], default: [] },
    looseLines: { type: [SalesInvoiceLooseLineSchema], default: [] },
    totalPieces: { type: Number, required: true, min: 1, validate: positiveIntValidator },
    grossAmountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    subtotalTaxablePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    lineDiscountTotalPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    billDiscountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    discountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    cgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    sgstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    igstPaise: { type: Number, required: true, min: 0, validate: nonNegativeIntValidator },
    totalGstPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    roundOffPaise: {
      type: Number,
      required: true,
      default: 0,
      validate: integerValidator,
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: nonNegativeIntValidator,
    },
    totalCogsPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    paidAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    returnedAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    balanceDuePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
    paymentMode: {
      type: String,
      enum: ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CREDIT", "MIXED"],
      required: true,
      default: "CREDIT",
    },
    paymentReferenceNo: { type: String, trim: true, default: "" },
    paymentReceiptId: { type: Schema.Types.ObjectId, ref: "PaymentReceipt" },
    idempotencyKey: { type: String, trim: true },
    paymentStatus: {
      type: String,
      enum: ["UNPAID", "PARTIAL", "PAID"],
      required: true,
      default: "UNPAID",
      index: true,
    },
    status: {
      type: String,
      enum: ["ISSUED", "CANCELLED"],
      required: true,
      default: "ISSUED",
      index: true,
    },
    notes: { type: String, trim: true, default: "" },
    receivedBy: { type: String, trim: true, default: "", maxlength: 120 },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    cancelReason: { type: String, trim: true },
    publicToken: { type: String, trim: true },
    publicTokenExpiresAt: { type: Date },
    publicTokenRevokedAt: { type: Date },
    publicTokenCreatedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

SalesInvoiceSchema.pre("validate", function () {
  const hasSets = Array.isArray(this.sizeSetLines) && this.sizeSetLines.length > 0;
  const hasLoose = Array.isArray(this.looseLines) && this.looseLines.length > 0;
  if (!hasSets && !hasLoose) {
    throw new Error(
      "SalesInvoice must contain at least one sizeSetLine or looseLine"
    );
  }
});

SalesInvoiceSchema.index({ customerId: 1, invoiceDate: -1 });
SalesInvoiceSchema.index({ paymentStatus: 1, dueDate: 1 });
SalesInvoiceSchema.index({ status: 1, createdAt: -1 });
SalesInvoiceSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
SalesInvoiceSchema.index({ publicToken: 1 }, { unique: true, sparse: true });

export const SalesInvoice =
  (mongoose.models.SalesInvoice as mongoose.Model<ISalesInvoice>) ||
  mongoose.model<ISalesInvoice>("SalesInvoice", SalesInvoiceSchema);
