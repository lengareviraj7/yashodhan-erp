import mongoose, { Schema, Types, type ClientSession } from "mongoose";
import { nonNegativeIntValidator } from "@/lib/db/validators";

export interface IInvoiceCounter {
  _id: Types.ObjectId;
  counterKey: string;
  prefix: string;
  fiscalYear: string;
  seq: number;
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceCounterSchema = new Schema<IInvoiceCounter>(
  {
    counterKey: { type: String, required: true, trim: true, uppercase: true },
    prefix: { type: String, required: true, trim: true, uppercase: true },
    fiscalYear: { type: String, required: true, trim: true },
    seq: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: nonNegativeIntValidator,
    },
  },
  { timestamps: true }
);

InvoiceCounterSchema.index({ counterKey: 1, fiscalYear: 1 }, { unique: true });

export const InvoiceCounter =
  (mongoose.models.InvoiceCounter as mongoose.Model<IInvoiceCounter>) ||
  mongoose.model<IInvoiceCounter>("InvoiceCounter", InvoiceCounterSchema);

export async function getNextSequence(
  counterKey: string,
  prefix: string,
  session?: ClientSession,
  padLength = 4
): Promise<string> {
  const year = String(new Date().getFullYear());
  const normalizedKey = counterKey.trim().toUpperCase();
  const normalizedPrefix = prefix.trim().toUpperCase();

  const doc = await InvoiceCounter.findOneAndUpdate(
    { counterKey: normalizedKey, fiscalYear: year },
    {
      $inc: { seq: 1 },
      $setOnInsert: {
        counterKey: normalizedKey,
        prefix: normalizedPrefix,
        fiscalYear: year,
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      session,
    }
  );

  const padded = String(doc.seq).padStart(padLength, "0");
  return `${normalizedPrefix}-${year}-${padded}`;
}
