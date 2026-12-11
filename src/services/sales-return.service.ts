import { Types, type ClientSession } from "mongoose";
import { z } from "zod";
import { ApiError } from "@/lib/errors";
import { hasPermission } from "@/lib/auth/permissions";
import { formatPaiseINR, roundRupeePaise, rupeesToPaise } from "@/lib/format";
import { salesReturnCreateSchema } from "@/lib/validation/phase2";
import { recordAuditLog } from "@/models/AuditLog";
import { Customer } from "@/models/Customer";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { getNextSequence } from "@/models/InvoiceCounter";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant, type IProductVariant } from "@/models/ProductVariant";
import { SalesInvoice, type ISalesInvoice } from "@/models/SalesInvoice";
import {
  SalesReturn,
  type ISalesReturn,
  type SalesReturnRefundMode,
} from "@/models/SalesReturn";
import { getShopSettings } from "@/models/ShopSettings";
import { StockMovement } from "@/models/StockMovement";
import {
  recalculateCustomerLedger,
  serializeCustomer,
  type CustomerDTO,
} from "@/services/customer.service";
import type { UserRole } from "@/types/next-auth";

export type CreateSalesReturnInput = z.infer<typeof salesReturnCreateSchema>;

export interface SalesReturnItemDTO {
  productVariantId: string;
  sku: string;
  productName: string;
  color: string;
  size: string;
  returnedQty: number;
  ratePerPiecePaise: number;
  costPerPiecePaise?: number;
  gstRate: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  restockable: boolean;
}

export interface SalesReturnDTO {
  _id: string;
  returnNumber: string;
  customerId: string;
  customerName: string;
  salesInvoiceId: string | null;
  originalInvoiceNumber: string;
  returnDate: string;
  isInterState: boolean;
  items: SalesReturnItemDTO[];
  totalReturnedPieces: number;
  subtotalTaxablePaise: number;
  totalGstPaise: number;
  roundOffPaise: number;
  totalReturnPaise: number;
  refundMode: SalesReturnRefundMode;
  status: "POSTED" | "CANCELLED";
  reason: string;
  createdByName: string;
  createdAt: string;
}

export interface ReturnableInvoiceVariantDTO {
  productVariantId: string;
  sku: string;
  productName: string;
  styleCode: string;
  color: string;
  size: string;
  soldQty: number;
  alreadyReturnedQty: number;
  returnableQty: number;
  ratePerPiecePaise: number;
  gstRate: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function serializeSalesReturn(
  doc: ISalesReturn,
  role: UserRole
): SalesReturnDTO {
  const canViewCost = hasPermission(role, "products:cost");
  return {
    _id: doc._id.toString(),
    returnNumber: doc.returnNumber,
    customerId: doc.customerId.toString(),
    customerName: doc.customerName,
    salesInvoiceId: doc.salesInvoiceId ? doc.salesInvoiceId.toString() : null,
    originalInvoiceNumber: doc.originalInvoiceNumber || "",
    returnDate: doc.returnDate.toISOString(),
    isInterState: Boolean(doc.isInterState),
    items: (doc.items ?? []).map((it) => ({
      productVariantId: it.productVariantId.toString(),
      sku: it.sku,
      productName: it.productName,
      color: it.color,
      size: it.size,
      returnedQty: it.returnedQty,
      ratePerPiecePaise: it.ratePerPiecePaise,
      ...(canViewCost ? { costPerPiecePaise: it.costPerPiecePaise ?? 0 } : {}),
      gstRate: it.gstRate,
      taxableAmountPaise: it.taxableAmountPaise,
      cgstPaise: it.cgstPaise,
      sgstPaise: it.sgstPaise,
      igstPaise: it.igstPaise,
      lineTotalPaise: it.lineTotalPaise,
      restockable: Boolean(it.restockable),
    })),
    totalReturnedPieces: doc.totalReturnedPieces,
    subtotalTaxablePaise: doc.subtotalTaxablePaise,
    totalGstPaise: doc.totalGstPaise,
    roundOffPaise: doc.roundOffPaise ?? 0,
    totalReturnPaise: doc.totalReturnPaise,
    refundMode: doc.refundMode,
    status: doc.status,
    reason: doc.reason,
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

function buildInvoiceSoldVariantMap(invoice: ISalesInvoice): Map<
  string,
  {
    productVariantId: string;
    sku: string;
    productName: string;
    styleCode: string;
    color: string;
    size: string;
    soldQty: number;
    weightedNetAmountPaise: number;
    weightedCostPaise: number;
    gstRate: number;
  }
> {
  const map = new Map<
    string,
    {
      productVariantId: string;
      sku: string;
      productName: string;
      styleCode: string;
      color: string;
      size: string;
      soldQty: number;
      weightedNetAmountPaise: number;
      weightedCostPaise: number;
      gstRate: number;
    }
  >();

  for (const sl of invoice.sizeSetLines ?? []) {
    const grossSum = (sl.variantBreakdown ?? []).reduce(
      (s, vb) => s + vb.totalQty * vb.ratePerPiecePaise,
      0
    );
    const lineTargetTotal =
      invoice.taxMode === "INCLUSIVE"
        ? sl.lineTotalPaise
        : sl.taxableAmountPaise;

    for (const vb of sl.variantBreakdown ?? []) {
      const id = vb.productVariantId.toString();
      const vbGross = vb.totalQty * vb.ratePerPiecePaise;
      const lineShare =
        grossSum > 0
          ? Math.round((lineTargetTotal * vbGross) / grossSum)
          : Math.round(
              (lineTargetTotal * vb.totalQty) / Math.max(1, sl.totalPieces)
            );
      const existing = map.get(id);
      if (existing) {
        existing.soldQty += vb.totalQty;
        existing.weightedNetAmountPaise += lineShare;
        existing.weightedCostPaise +=
          vb.totalQty * (vb.costPerPiecePaise ?? 0);
      } else {
        map.set(id, {
          productVariantId: id,
          sku: vb.sku,
          productName: sl.productName,
          styleCode: sl.styleCode,
          color: sl.color,
          size: vb.size,
          soldQty: vb.totalQty,
          weightedNetAmountPaise: lineShare,
          weightedCostPaise: vb.totalQty * (vb.costPerPiecePaise ?? 0),
          gstRate: invoice.gstEnabled ? sl.gstRate : 0,
        });
      }
    }
  }

  for (const ll of invoice.looseLines ?? []) {
    const id = ll.productVariantId.toString();
    const lineTargetTotal =
      invoice.taxMode === "INCLUSIVE" ? ll.lineTotalPaise : ll.taxableAmountPaise;
    const existing = map.get(id);
    if (existing) {
      existing.soldQty += ll.quantity;
      existing.weightedNetAmountPaise += lineTargetTotal;
      existing.weightedCostPaise += ll.quantity * (ll.costPerPiecePaise ?? 0);
    } else {
      map.set(id, {
        productVariantId: id,
        sku: ll.sku,
        productName: ll.productName,
        styleCode: ll.styleCode,
        color: ll.color,
        size: ll.size,
        soldQty: ll.quantity,
        weightedNetAmountPaise: lineTargetTotal,
        weightedCostPaise: ll.quantity * (ll.costPerPiecePaise ?? 0),
        gstRate: invoice.gstEnabled ? ll.gstRate : 0,
      });
    }
  }

  return map;
}

export async function getReturnableInvoiceItems(
  salesInvoiceId: string
): Promise<{
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  items: ReturnableInvoiceVariantDTO[];
}> {
  if (!Types.ObjectId.isValid(salesInvoiceId)) {
    throw new ApiError(400, "Invalid invoice ID");
  }

  const invoice = await SalesInvoice.findById(salesInvoiceId).lean();
  if (!invoice) {
    throw new ApiError(404, "Sales invoice not found");
  }
  if (invoice.status !== "ISSUED") {
    throw new ApiError(400, "Cancelled invoices cannot be returned");
  }

  const priorReturns = await SalesReturn.find({
    salesInvoiceId: invoice._id,
    status: "POSTED",
  })
    .select("items")
    .lean();

  const returnedByVariant = new Map<string, number>();
  for (const ret of priorReturns) {
    for (const it of ret.items ?? []) {
      const id = it.productVariantId.toString();
      returnedByVariant.set(
        id,
        (returnedByVariant.get(id) ?? 0) + it.returnedQty
      );
    }
  }

  const soldMap = buildInvoiceSoldVariantMap(invoice as ISalesInvoice);
  const items: ReturnableInvoiceVariantDTO[] = [];
  for (const entry of soldMap.values()) {
    const alreadyReturnedQty = returnedByVariant.get(entry.productVariantId) ?? 0;
    const returnableQty = Math.max(0, entry.soldQty - alreadyReturnedQty);
    const ratePerPiecePaise =
      entry.soldQty > 0
        ? Math.max(0, Math.round(entry.weightedNetAmountPaise / entry.soldQty))
        : 0;
    items.push({
      productVariantId: entry.productVariantId,
      sku: entry.sku,
      productName: entry.productName,
      styleCode: entry.styleCode,
      color: entry.color,
      size: entry.size,
      soldQty: entry.soldQty,
      alreadyReturnedQty,
      returnableQty,
      ratePerPiecePaise,
      gstRate: entry.gstRate,
    });
  }

  return {
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId.toString(),
    customerName: invoice.customerName,
    items,
  };
}

export async function listSalesReturns(params: {
  role: UserRole;
  customerId?: string;
  salesInvoiceId?: string;
  search?: string;
  limit?: number;
}): Promise<{
  returns: SalesReturnDTO[];
  summary: {
    totalReturns: number;
    totalReturnedPieces: number;
    totalReturnPaise: number;
  };
}> {
  const filter: Record<string, unknown> = {};
  if (params.customerId) {
    if (!Types.ObjectId.isValid(params.customerId)) {
      throw new ApiError(400, "Invalid customer ID filter");
    }
    filter.customerId = new Types.ObjectId(params.customerId);
  }
  if (params.salesInvoiceId) {
    if (!Types.ObjectId.isValid(params.salesInvoiceId)) {
      throw new ApiError(400, "Invalid invoice ID filter");
    }
    filter.salesInvoiceId = new Types.ObjectId(params.salesInvoiceId);
  }
  if (params.search && params.search.trim()) {
    const rx = new RegExp(escapeRegex(params.search.trim()), "i");
    filter.$or = [
      { returnNumber: rx },
      { customerName: rx },
      { originalInvoiceNumber: rx },
      { reason: rx },
    ];
  }

  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const docs = await SalesReturn.find(filter)
    .sort({ returnDate: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  const serialized = docs.map((d) =>
    serializeSalesReturn(d as ISalesReturn, params.role)
  );
  const posted = serialized.filter((r) => r.status === "POSTED");

  return {
    returns: serialized,
    summary: {
      totalReturns: posted.length,
      totalReturnedPieces: posted.reduce(
        (sum, r) => sum + r.totalReturnedPieces,
        0
      ),
      totalReturnPaise: posted.reduce((sum, r) => sum + r.totalReturnPaise, 0),
    },
  };
}

export async function createSalesReturn(params: {
  input: CreateSalesReturnInput;
  actor: { id: string; username: string; name: string; role: UserRole };
  session: ClientSession;
}): Promise<{
  salesReturn: SalesReturnDTO;
  customer: CustomerDTO;
}> {
  const { input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);

  const returnDate = new Date(input.returnDate);
  if (Number.isNaN(returnDate.getTime())) {
    throw new ApiError(400, "Invalid return date");
  }

  const settings = await getShopSettings();

  let invoice: (ISalesInvoice & { save: (opts?: { session?: ClientSession }) => Promise<unknown> }) | null =
    null;
  if (input.salesInvoiceId) {
    invoice = await SalesInvoice.findById(input.salesInvoiceId).session(session);
    if (!invoice) {
      throw new ApiError(404, "Referenced sales invoice was not found");
    }
    if (invoice.status !== "ISSUED") {
      throw new ApiError(400, "Cannot record return against a cancelled invoice");
    }
    if (
      input.customerId &&
      input.customerId !== invoice.customerId.toString()
    ) {
      throw new ApiError(
        400,
        "Selected invoice does not belong to the chosen customer"
      );
    }
  }

  const resolvedCustomerId = invoice
    ? invoice.customerId
    : new Types.ObjectId(input.customerId!);

  const customer = await Customer.findOne({
    _id: resolvedCustomerId,
    isDeleted: false,
  }).session(session);
  if (!customer) {
    throw new ApiError(404, "Customer not found");
  }

  const gstEnabled = invoice
    ? Boolean(invoice.gstEnabled ?? true)
    : Boolean(settings.gstEnabled);
  const taxMode = invoice ? (invoice.taxMode ?? "EXCLUSIVE") : settings.taxMode;
  const isInterState =
    input.isInterState ??
    (invoice
      ? Boolean(invoice.isInterState)
      : Boolean(
          customer.stateCode &&
            settings.stateCode &&
            customer.stateCode.trim() !== settings.stateCode.trim()
        ));
  const roundOffEnabled = Boolean(settings.roundOffEnabled);

  // If linked to an invoice, validate sold vs already returned quantities per variant
  let soldMap: ReturnType<typeof buildInvoiceSoldVariantMap> | null = null;
  const priorReturnedByVariant = new Map<string, number>();
  if (invoice) {
    soldMap = buildInvoiceSoldVariantMap(invoice);
    const priorReturns = await SalesReturn.find({
      salesInvoiceId: invoice._id,
      status: "POSTED",
    })
      .select("items")
      .session(session)
      .lean();
    for (const ret of priorReturns) {
      for (const it of ret.items ?? []) {
        const vid = it.productVariantId.toString();
        priorReturnedByVariant.set(
          vid,
          (priorReturnedByVariant.get(vid) ?? 0) + it.returnedQty
        );
      }
    }
  }

  // Validate aggregate returnedQty per variant when linked to an invoice
  const totalRequestedByVariant = new Map<string, number>();
  for (const row of input.items) {
    totalRequestedByVariant.set(
      row.productVariantId,
      (totalRequestedByVariant.get(row.productVariantId) ?? 0) +
        row.returnedQty
    );
  }
  if (invoice && soldMap) {
    for (const [vid, reqQty] of totalRequestedByVariant.entries()) {
      const soldEntry = soldMap.get(vid);
      if (!soldEntry) {
        throw new ApiError(
          400,
          `Returned shirt variant does not belong to invoice ${invoice.invoiceNumber}`
        );
      }
      const already = priorReturnedByVariant.get(vid) ?? 0;
      const returnable = Math.max(0, soldEntry.soldQty - already);
      if (reqQty > returnable) {
        throw new ApiError(
          400,
          `Cannot return ${reqQty} pcs of ${soldEntry.sku} (${soldEntry.size}): only ${returnable} pc(s) remaining returnable on ${invoice.invoiceNumber}`
        );
      }
    }
  }

  const returnItems: Array<{
    productVariantId: Types.ObjectId;
    productStyleId: Types.ObjectId;
    sku: string;
    productName: string;
    color: string;
    size: string;
    returnedQty: number;
    ratePerPiecePaise: number;
    costPerPiecePaise: number;
    gstRate: number;
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
    restockable: boolean;
  }> = [];

  let subtotalTaxablePaise = 0;
  let totalGstPaise = 0;
  let exactTotalPaise = 0;

  for (const row of input.items) {
    const variant = await ProductVariant.findOne({
      _id: row.productVariantId,
      isDeleted: false,
    })
      .session(session)
      .lean();
    if (!variant) {
      throw new ApiError(404, "Referenced shirt variant was not found");
    }
    const style = await ProductStyle.findById(variant.productStyleId)
      .session(session)
      .lean();
    if (!style) {
      throw new ApiError(404, "Referenced product style was not found");
    }

    const soldEntry = soldMap?.get(variant._id.toString());
    const ratePerPiecePaise =
      row.ratePerPiece !== undefined
        ? rupeesToPaise(row.ratePerPiece)
        : soldEntry && soldEntry.soldQty > 0
          ? Math.max(0, Math.round(soldEntry.weightedNetAmountPaise / soldEntry.soldQty))
          : variant.wholesaleRatePaise;

    const costPerPiecePaise =
      soldEntry && soldEntry.soldQty > 0
        ? Math.max(0, Math.round(soldEntry.weightedCostPaise / soldEntry.soldQty))
        : variant.costPricePaise ?? 0;

    const effectiveGstRate = !gstEnabled
      ? 0
      : row.gstRate !== undefined
        ? row.gstRate
        : soldEntry
          ? soldEntry.gstRate
          : (style.gstRate ?? settings.defaultGstRate ?? 5);

    const grossPaise = ratePerPiecePaise * row.returnedQty;
    let taxablePaise = grossPaise;
    let gstPaise = 0;

    if (effectiveGstRate > 0) {
      if (taxMode === "EXCLUSIVE") {
        taxablePaise = grossPaise;
        gstPaise = Math.round((taxablePaise * effectiveGstRate) / 100);
      } else {
        taxablePaise = Math.round(
          (grossPaise * 100) / (100 + effectiveGstRate)
        );
        gstPaise = Math.max(0, grossPaise - taxablePaise);
      }
    }

    const cgstPaise = isInterState ? 0 : Math.floor(gstPaise / 2);
    const sgstPaise = isInterState ? 0 : gstPaise - cgstPaise;
    const igstPaise = isInterState ? gstPaise : 0;
    const lineTotalPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise;

    subtotalTaxablePaise += taxablePaise;
    totalGstPaise += cgstPaise + sgstPaise + igstPaise;
    exactTotalPaise += lineTotalPaise;

    returnItems.push({
      productVariantId: variant._id,
      productStyleId: variant.productStyleId,
      sku: variant.sku,
      productName: style.name,
      color: variant.color,
      size: variant.size,
      returnedQty: row.returnedQty,
      ratePerPiecePaise,
      costPerPiecePaise,
      gstRate: effectiveGstRate,
      taxableAmountPaise: taxablePaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      lineTotalPaise,
      restockable: row.restockable ?? true,
    });
  }

  const { roundedPaise: totalReturnPaise, roundOffPaise } = roundOffEnabled
    ? roundRupeePaise(exactTotalPaise)
    : { roundedPaise: exactTotalPaise, roundOffPaise: 0 };

  let returnNumber = "";
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = await getNextSequence("SALES_RETURN", "SRN", session, 4);
    const conflict = await SalesReturn.findOne({ returnNumber: candidate })
      .select("_id")
      .session(session)
      .lean();
    if (!conflict) {
      returnNumber = candidate;
      break;
    }
  }
  if (!returnNumber) {
    throw new ApiError(500, "Unable to allocate unique sales return number");
  }

  const totalReturnedPieces = returnItems.reduce(
    (sum, it) => sum + it.returnedQty,
    0
  );

  const [createdReturn] = await SalesReturn.create(
    [
      {
        returnNumber,
        customerId: customer._id,
        customerName: customer.shopName,
        ...(invoice
          ? {
              salesInvoiceId: invoice._id,
              originalInvoiceNumber: invoice.invoiceNumber,
            }
          : { originalInvoiceNumber: "" }),
        returnDate,
        isInterState,
        items: returnItems.map((it) => ({
          productVariantId: it.productVariantId,
          sku: it.sku,
          productName: it.productName,
          color: it.color,
          size: it.size,
          returnedQty: it.returnedQty,
          ratePerPiecePaise: it.ratePerPiecePaise,
          costPerPiecePaise: it.costPerPiecePaise,
          gstRate: it.gstRate,
          taxableAmountPaise: it.taxableAmountPaise,
          cgstPaise: it.cgstPaise,
          sgstPaise: it.sgstPaise,
          igstPaise: it.igstPaise,
          lineTotalPaise: it.lineTotalPaise,
          restockable: it.restockable,
        })),
        totalReturnedPieces,
        subtotalTaxablePaise,
        totalGstPaise,
        roundOffPaise,
        totalReturnPaise,
        refundMode: input.refundMode ?? "ADJUST_BALANCE",
        status: "POSTED",
        reason: input.reason.trim(),
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  // Restock SELLABLE variants or record DEFECTIVE return stock movements
  for (const item of returnItems) {
    if (item.restockable) {
      const updated = await ProductVariant.findOneAndUpdate(
        { _id: item.productVariantId, isDeleted: false },
        { $inc: { currentStock: item.returnedQty } },
        { returnDocument: "after", session }
      );
      if (!updated) {
        throw new ApiError(404, `Variant ${item.sku} could not be restocked`);
      }

      await StockMovement.create(
        [
          {
            itemType: "FINISHED_GOOD",
            stockBucket: "SELLABLE",
            productStyleId: item.productStyleId,
            productVariantId: item.productVariantId,
            color: item.color,
            size: item.size,
            skuLabel: item.sku,
            movementType: "SALES_RETURN",
            quantityDelta: item.returnedQty,
            balanceAfter: updated.currentStock,
            unit: "PIECE",
            unitCostPaise: item.costPerPiecePaise,
            totalValuePaise: item.returnedQty * item.costPerPiecePaise,
            referenceType: "SALES_RETURN",
            referenceId: createdReturn._id,
            referenceNumber: returnNumber,
            notes: `Returned ${item.returnedQty} pc(s) from ${customer.shopName}${invoice ? ` (${invoice.invoiceNumber})` : ""} — ${input.reason.trim()}`,
            createdBy: actorId,
            createdByName: actor.name,
          },
        ],
        { session }
      );
    } else {
      const currentVar = (await ProductVariant.findById(item.productVariantId)
        .select("currentStock")
        .session(session)
        .lean()) as Pick<IProductVariant, "currentStock"> | null;
      await StockMovement.create(
        [
          {
            itemType: "FINISHED_GOOD",
            stockBucket: "DEFECTIVE",
            productStyleId: item.productStyleId,
            productVariantId: item.productVariantId,
            color: item.color,
            size: item.size,
            skuLabel: item.sku,
            movementType: "SALES_RETURN",
            quantityDelta: item.returnedQty,
            balanceAfter: currentVar?.currentStock ?? 0,
            unit: "PIECE",
            unitCostPaise: item.costPerPiecePaise,
            totalValuePaise: item.returnedQty * item.costPerPiecePaise,
            referenceType: "SALES_RETURN",
            referenceId: createdReturn._id,
            referenceNumber: returnNumber,
            notes: `Damaged return ${item.returnedQty} pc(s) from ${customer.shopName}${invoice ? ` (${invoice.invoiceNumber})` : ""} — ${input.reason.trim()}`,
            createdBy: actorId,
            createdByName: actor.name,
          },
        ],
        { session }
      );
    }
  }

  // Update linked invoice returnedAmountPaise & balanceDuePaise if present
  if (invoice) {
    invoice.returnedAmountPaise =
      (invoice.returnedAmountPaise || 0) + totalReturnPaise;
    invoice.balanceDuePaise = Math.max(
      0,
      invoice.grandTotalPaise -
        (invoice.paidAmountPaise || 0) -
        invoice.returnedAmountPaise
    );
    const settled =
      (invoice.paidAmountPaise || 0) + invoice.returnedAmountPaise;
    if (invoice.balanceDuePaise === 0) {
      invoice.paymentStatus = "PAID";
    } else if (settled > 0) {
      invoice.paymentStatus = "PARTIAL";
    } else {
      invoice.paymentStatus = "UNPAID";
    }
    await invoice.save({ session });
  }

  // Ledger credit entry for the sales return
  const refundMode = input.refundMode ?? "ADJUST_BALANCE";
  await CustomerLedgerEntry.create(
    [
      {
        customerId: customer._id,
        entryDate: returnDate,
        entryType: "SALES_RETURN",
        debitPaise: 0,
        creditPaise: totalReturnPaise,
        runningBalancePaise: Math.max(
          0,
          customer.outstandingBalancePaise - totalReturnPaise
        ),
        referenceType: "SALES_RETURN",
        referenceId: createdReturn._id,
        referenceNumber: returnNumber,
        description: `Product return ${returnNumber} (${totalReturnedPieces} pcs)${invoice ? ` against ${invoice.invoiceNumber}` : ""} — ${input.reason.trim()}`,
        createdBy: actorId,
      },
    ],
    { session }
  );

  // If paid out immediately in Cash/UPI/Bank instead of adjusting ledger balance,
  // post the balancing refund payout debit so outstanding balance remains accurate.
  if (refundMode !== "ADJUST_BALANCE" && totalReturnPaise > 0) {
    await CustomerLedgerEntry.create(
      [
        {
          customerId: customer._id,
          entryDate: returnDate,
          entryType: "DEBIT_ADJUSTMENT",
          debitPaise: totalReturnPaise,
          creditPaise: 0,
          runningBalancePaise: customer.outstandingBalancePaise,
          paymentMode: refundMode,
          referenceType: "SALES_RETURN",
          referenceId: createdReturn._id,
          referenceNumber: returnNumber,
          description: `Refund paid via ${refundMode.replaceAll("_", " ")} for return ${returnNumber}`,
          createdBy: actorId,
        },
      ],
      { session }
    );
  }

  const updatedCustomer = await recalculateCustomerLedger(
    customer._id,
    session,
    actorId
  );

  await recordAuditLog(
    {
      actor,
      action: "SALES_RETURN_CREATED",
      entityType: "SALES_RETURN",
      entityId: createdReturn._id.toString(),
      entityLabel: `${returnNumber} (${customer.shopName})`,
      summary: `Recorded product return ${returnNumber} from "${customer.shopName}" (${totalReturnedPieces} pcs, ${formatPaiseINR(totalReturnPaise)}, ${refundMode})`,
      afterSnapshot: {
        returnNumber,
        customerId: customer._id.toString(),
        salesInvoiceId: invoice?._id.toString() ?? null,
        totalReturnedPieces,
        totalReturnPaise,
        refundMode,
        reason: input.reason.trim(),
      },
    },
    session
  );

  return {
    salesReturn: serializeSalesReturn(createdReturn, actor.role),
    customer: serializeCustomer(updatedCustomer),
  };
}
