import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatDate, formatPaiseINR, rupeesToPaise } from "@/lib/format";
import { escapeRegex, parseDateRangeFilter } from "@/lib/validation/common";
import { Customer, type ICustomer } from "@/models/Customer";
import {
  CustomerLedgerEntry,
  type ICustomerLedgerEntry,
} from "@/models/CustomerLedgerEntry";
import { SalesInvoice, type ISalesInvoice } from "@/models/SalesInvoice";
import {
  PaymentReceipt,
  type IPaymentReceipt,
  type ReceiptPaymentMode,
} from "@/models/PaymentReceipt";
import { SalesReturn, type ISalesReturn } from "@/models/SalesReturn";
import { getShopSettings } from "@/models/ShopSettings";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";

export interface CustomerDTO {
  _id: string;
  customerCode: string;
  shopName: string;
  ownerName: string;
  phone: string;
  alternatePhone: string;
  email: string;
  village: string;
  city: string;
  district: string;
  address: string;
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
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerListItemDTO extends CustomerDTO {
  totalBills: number;
  lastPurchaseDate: string | null;
}

export interface CustomerListSummaryDTO {
  totalCustomers: number;
  activeCustomers: number;
  inactiveCustomers: number;
  customersWithPendingCount: number;
  totalReceivablePaise: number;
  totalAdvanceCreditPaise: number;
  totalInvoicedPaise: number;
  totalCollectedPaise: number;
}

export interface CustomerInvoiceProductItemDTO {
  kind: "SET" | "LOOSE";
  productName: string;
  styleCode: string;
  color: string;
  setName?: string;
  setCount?: number;
  size?: string;
  pieces: number;
}

export interface CustomerPurchaseHistoryItemDTO {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  status: "ISSUED" | "CANCELLED";
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  paymentMode: string;
  products: CustomerInvoiceProductItemDTO[];
  productsLabel: string;
  totalSetCount: number;
  totalPieces: number;
  grandTotalPaise: number;
  paidAmountPaise: number;
  returnedAmountPaise: number;
  balanceDuePaise: number;
  notes: string;
  createdByName: string;
}

export interface CustomerPaymentReceiptDTO {
  _id: string;
  receiptNumber: string;
  customerId: string;
  customerName: string;
  receiptDate: string;
  amountPaise: number;
  paymentMode: ReceiptPaymentMode;
  referenceNo: string;
  allocations: Array<{
    salesInvoiceId: string;
    invoiceNumber: string;
    allocatedPaise: number;
  }>;
  unallocatedPaise: number;
  status: "POSTED" | "REVERSED";
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface CustomerReturnDTO {
  _id: string;
  returnNumber: string;
  salesInvoiceId?: string;
  originalInvoiceNumber: string;
  returnDate: string;
  totalReturnedPieces: number;
  totalReturnPaise: number;
  refundMode: string;
  status: "POSTED" | "CANCELLED";
  reason: string;
  createdByName: string;
}

export interface CustomerLedgerRowDTO {
  _id: string;
  customerId: string;
  entryDate: string;
  entryType: string;
  particulars: string;
  paymentMode?: string;
  referenceType: string;
  referenceId: string;
  referenceNumber: string;
  debitPaise: number;
  creditPaise: number;
  runningBalancePaise: number;
  createdAt: string;
}

export interface CustomerProfileDTO {
  customer: CustomerDTO;
  summary: {
    totalPurchasesPaise: number;
    totalPaidPaise: number;
    totalReturnedPaise: number;
    openingBalancePaise: number;
    outstandingBalancePaise: number;
    totalInvoices: number;
    pendingInvoicesCount: number;
    totalReceiptsCount: number;
    totalReturnsCount: number;
    totalShirtsPurchased: number;
    lastPurchaseDate: string | null;
  };
  openInvoices: CustomerPurchaseHistoryItemDTO[];
  invoices: CustomerPurchaseHistoryItemDTO[];
  payments: CustomerPaymentReceiptDTO[];
  returns: CustomerReturnDTO[];
  ledgerEntries: CustomerLedgerRowDTO[];
  statementSummary: {
    openingBalancePaise: number;
    totalDebitPaise: number;
    totalCreditPaise: number;
    closingBalancePaise: number;
    fromDate: string | null;
    toDate: string | null;
  };
}

export function serializeCustomer(c: ICustomer): CustomerDTO {
  return {
    _id: c._id.toString(),
    customerCode: c.customerCode,
    shopName: c.shopName,
    ownerName: c.ownerName || "",
    phone: c.phone || "",
    alternatePhone: c.alternatePhone || "",
    email: c.email || "",
    village: c.village || "",
    city: c.city || "",
    district: c.district || "",
    address: c.address || "",
    state: c.state || "Maharashtra",
    stateCode: c.stateCode || "27",
    pincode: c.pincode || "",
    gstin: c.gstin || "",
    creditLimitPaise: c.creditLimitPaise || 0,
    paymentTermsDays: c.paymentTermsDays ?? 15,
    openingBalancePaise: c.openingBalancePaise || 0,
    totalInvoicedPaise: c.totalInvoicedPaise || 0,
    totalPaidPaise: c.totalPaidPaise || 0,
    totalReturnedPaise: c.totalReturnedPaise || 0,
    outstandingBalancePaise: c.outstandingBalancePaise || 0,
    notes: c.notes || "",
    isActive: Boolean(c.isActive),
    createdAt: c.createdAt?.toISOString(),
    updatedAt: c.updatedAt?.toISOString(),
  };
}

export function serializePaymentReceipt(
  doc: IPaymentReceipt
): CustomerPaymentReceiptDTO {
  return {
    _id: doc._id.toString(),
    receiptNumber: doc.receiptNumber,
    customerId: doc.customerId.toString(),
    customerName: doc.customerName,
    receiptDate: doc.receiptDate.toISOString(),
    amountPaise: doc.amountPaise,
    paymentMode: doc.paymentMode,
    referenceNo: doc.referenceNo || "",
    allocations: (doc.allocations ?? []).map((a) => ({
      salesInvoiceId: a.salesInvoiceId.toString(),
      invoiceNumber: a.invoiceNumber,
      allocatedPaise: a.allocatedPaise,
    })),
    unallocatedPaise: doc.unallocatedPaise || 0,
    status: doc.status,
    notes: doc.notes || "",
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

function serializeInvoiceForCustomer(
  inv: ISalesInvoice
): CustomerPurchaseHistoryItemDTO {
  const products: CustomerInvoiceProductItemDTO[] = [];
  let totalSetCount = 0;

  for (const s of inv.sizeSetLines ?? []) {
    totalSetCount += s.setCount || 0;
    products.push({
      kind: "SET",
      productName: s.productName,
      styleCode: s.styleCode,
      color: s.color,
      setName: s.setName,
      setCount: s.setCount,
      pieces: s.totalPieces,
    });
  }

  for (const l of inv.looseLines ?? []) {
    products.push({
      kind: "LOOSE",
      productName: l.productName,
      styleCode: l.styleCode,
      color: l.color,
      size: l.size,
      pieces: l.quantity,
    });
  }

  const productsLabel = products
    .map((p) =>
      p.kind === "SET"
        ? `${p.productName} (${p.color}) × ${p.setCount} ${p.setName || "set"}`
        : `${p.productName} (${p.color} ${p.size}) × ${p.pieces} pcs`
    )
    .join("; ");

  return {
    _id: inv._id.toString(),
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.invoiceDate.toISOString(),
    dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
    status: inv.status,
    paymentStatus: inv.paymentStatus,
    paymentMode: inv.paymentMode,
    products,
    productsLabel: productsLabel || `${inv.totalPieces} shirt pcs`,
    totalSetCount,
    totalPieces: inv.totalPieces,
    grandTotalPaise: inv.grandTotalPaise,
    paidAmountPaise: inv.paidAmountPaise,
    returnedAmountPaise: inv.returnedAmountPaise || 0,
    balanceDuePaise: inv.balanceDuePaise,
    notes: inv.notes || "",
    createdByName: inv.createdByName,
  };
}

function sortLedgerChronologically<
  T extends {
    entryType: string;
    entryDate: Date;
    createdAt: Date;
    _id: Types.ObjectId;
  },
>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const aIsOpen = a.entryType === "OPENING_BALANCE" ? 0 : 1;
    const bIsOpen = b.entryType === "OPENING_BALANCE" ? 0 : 1;
    if (aIsOpen !== bIsOpen) return aIsOpen - bIsOpen;

    const dateDiff = a.entryDate.getTime() - b.entryDate.getTime();
    if (dateDiff !== 0) return dateDiff;

    const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff;

    return a._id.toString().localeCompare(b._id.toString());
  });
}

/**
 * Deterministic server-side recalculation of a customer's running ledger
 * and denormalized totalInvoiced / totalPaid / totalReturned / outstandingBalance fields.
 * Must be awaited sequentially on the provided Mongoose session.
 */
export async function recalculateCustomerLedger(
  customerId: Types.ObjectId | string,
  session: ClientSession,
  actorId?: Types.ObjectId
): Promise<ICustomer> {
  const custObjId =
    typeof customerId === "string"
      ? new Types.ObjectId(customerId)
      : customerId;

  const customer = await Customer.findOne({
    _id: custObjId,
    isDeleted: false,
  }).session(session);

  if (!customer) {
    throw new ApiError(404, "Customer not found");
  }

  let rawEntries = await CustomerLedgerEntry.find({
    customerId: customer._id,
  }).session(session);

  // Self-heal missing OPENING_BALANCE ledger entry if opening balance is non-zero
  const hasOpeningRow = rawEntries.some(
    (entry) => entry.entryType === "OPENING_BALANCE"
  );
  if (!hasOpeningRow && customer.openingBalancePaise !== 0) {
    const fallbackActorId =
      actorId ?? customer.updatedBy ?? customer.createdBy ?? customer._id;
    const [createdOpening] = await CustomerLedgerEntry.create(
      [
        {
          customerId: customer._id,
          entryDate: customer.createdAt ?? new Date(),
          entryType: "OPENING_BALANCE",
          debitPaise:
            customer.openingBalancePaise > 0 ? customer.openingBalancePaise : 0,
          creditPaise:
            customer.openingBalancePaise < 0
              ? Math.abs(customer.openingBalancePaise)
              : 0,
          runningBalancePaise: customer.openingBalancePaise,
          referenceType: "CUSTOMER",
          referenceId: customer._id,
          referenceNumber: customer.customerCode,
          description: `Opening balance for ${customer.shopName}`,
          createdBy: fallbackActorId,
        },
      ],
      { session }
    );
    rawEntries = [createdOpening, ...rawEntries];
  }

  const orderedEntries = sortLedgerChronologically(rawEntries);
  let running = 0;

  for (const entry of orderedEntries) {
    running += (entry.debitPaise || 0) - (entry.creditPaise || 0);
    if (entry.runningBalancePaise !== running) {
      await CustomerLedgerEntry.updateOne(
        { _id: entry._id },
        { $set: { runningBalancePaise: running } },
        { session }
      );
    }
  }

  const issuedInvoices = await SalesInvoice.find({
    customerId: customer._id,
    status: "ISSUED",
  })
    .select("grandTotalPaise")
    .session(session)
    .lean();

  const postedReceipts = await PaymentReceipt.find({
    customerId: customer._id,
    status: "POSTED",
  })
    .select("amountPaise")
    .session(session)
    .lean();

  const postedReturns = await SalesReturn.find({
    customerId: customer._id,
    status: "POSTED",
  })
    .select("totalReturnPaise")
    .session(session)
    .lean();

  const totalInvoicedPaise = issuedInvoices.reduce(
    (sum, inv) => sum + (inv.grandTotalPaise || 0),
    0
  );
  const totalPaidPaise = postedReceipts.reduce(
    (sum, rec) => sum + (rec.amountPaise || 0),
    0
  );
  const totalReturnedPaise = postedReturns.reduce(
    (sum, ret) => sum + (ret.totalReturnPaise || 0),
    0
  );

  customer.totalInvoicedPaise = totalInvoicedPaise;
  customer.totalPaidPaise = totalPaidPaise;
  customer.totalReturnedPaise = totalReturnedPaise;
  customer.outstandingBalancePaise =
    orderedEntries.length > 0 ? running : customer.openingBalancePaise;
  if (actorId) {
    customer.updatedBy = actorId;
  }

  await customer.save({ session });
  return customer;
}

export interface ListCustomersFilters {
  search?: string | null;
  balanceStatus?: string | null;
  status?: string | null;
  village?: string | null;
  activeOnly?: boolean;
}

export async function listCustomers(
  filters: ListCustomersFilters = {}
): Promise<{
  customers: CustomerListItemDTO[];
  summary: CustomerListSummaryDTO;
  villages: string[];
}> {
  const query: Record<string, unknown> = { isDeleted: false };

  if (filters.activeOnly || filters.status === "ACTIVE") {
    query.isActive = true;
  } else if (filters.status === "INACTIVE") {
    query.isActive = false;
  }

  if (filters.balanceStatus === "PENDING") {
    query.outstandingBalancePaise = { $gt: 0 };
  } else if (filters.balanceStatus === "SETTLED") {
    query.outstandingBalancePaise = 0;
  } else if (filters.balanceStatus === "ADVANCE") {
    query.outstandingBalancePaise = { $lt: 0 };
  }

  if (filters.village && filters.village !== "ALL") {
    query.village = new RegExp(`^${escapeRegex(filters.village.trim())}$`, "i");
  }

  const search = filters.search?.trim();
  if (search) {
    const safeQ = new RegExp(escapeRegex(search.slice(0, 80)), "i");
    query.$or = [
      { shopName: safeQ },
      { ownerName: safeQ },
      { phone: safeQ },
      { village: safeQ },
      { city: safeQ },
      { district: safeQ },
      { customerCode: safeQ },
      { gstin: safeQ },
    ];
  }

  const [docs, allActiveForSummary, invoiceStats] = await Promise.all([
    Customer.find(query)
      .sort({ outstandingBalancePaise: -1, shopName: 1 })
      .lean(),
    Customer.find({ isDeleted: false })
      .select(
        "isActive village openingBalancePaise totalInvoicedPaise totalPaidPaise outstandingBalancePaise"
      )
      .lean(),
    SalesInvoice.aggregate<{
      _id: Types.ObjectId;
      totalBills: number;
      lastPurchaseDate: Date;
    }>([
      { $match: { status: "ISSUED" } },
      {
        $group: {
          _id: "$customerId",
          totalBills: { $sum: 1 },
          lastPurchaseDate: { $max: "$invoiceDate" },
        },
      },
    ]),
  ]);

  const invoiceStatMap = new Map(
    invoiceStats.map((st) => [
      st._id.toString(),
      {
        totalBills: st.totalBills || 0,
        lastPurchaseDate: st.lastPurchaseDate
          ? st.lastPurchaseDate.toISOString()
          : null,
      },
    ])
  );

  const customers: CustomerListItemDTO[] = docs.map((doc) => {
    const base = serializeCustomer(doc as ICustomer);
    const stat = invoiceStatMap.get(base._id);
    return {
      ...base,
      totalBills: stat?.totalBills ?? 0,
      lastPurchaseDate: stat?.lastPurchaseDate ?? null,
    };
  });

  const villageSet = new Set<string>();
  const summary: CustomerListSummaryDTO = {
    totalCustomers: allActiveForSummary.length,
    activeCustomers: 0,
    inactiveCustomers: 0,
    customersWithPendingCount: 0,
    totalReceivablePaise: 0,
    totalAdvanceCreditPaise: 0,
    totalInvoicedPaise: 0,
    totalCollectedPaise: 0,
  };

  for (const item of allActiveForSummary) {
    if (item.isActive) summary.activeCustomers += 1;
    else summary.inactiveCustomers += 1;

    if (item.village?.trim()) {
      villageSet.add(item.village.trim());
    }

    const bal = item.outstandingBalancePaise || 0;
    if (bal > 0) {
      summary.customersWithPendingCount += 1;
      summary.totalReceivablePaise += bal;
    } else if (bal < 0) {
      summary.totalAdvanceCreditPaise += Math.abs(bal);
    }

    summary.totalInvoicedPaise += item.totalInvoicedPaise || 0;
    summary.totalCollectedPaise += item.totalPaidPaise || 0;
  }

  return {
    customers,
    summary,
    villages: Array.from(villageSet).sort((a, b) => a.localeCompare(b)),
  };
}

export interface CreateCustomerInput {
  customerCode?: string;
  shopName: string;
  ownerName: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  village: string;
  city: string;
  district: string;
  address: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
  gstin: string;
  creditLimit?: number;
  paymentTermsDays?: number;
  openingBalance: number;
  notes: string;
  isActive?: boolean;
}

export async function createCustomer(params: {
  input: CreateCustomerInput;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<CustomerDTO> {
  const { input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);

  let customerCode = input.customerCode ? input.customerCode.trim().toUpperCase() : "";

  if (customerCode) {
    const existingCode = await Customer.findOne({ customerCode })
      .select("_id")
      .session(session)
      .lean();
    if (existingCode) {
      throw new ApiError(
        409,
        `Customer code ${customerCode} already exists`
      );
    }
  } else {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const candidate = await getNextSequence("CUSTOMER", "CUST", session, 4);
      const existingCode = await Customer.findOne({ customerCode: candidate })
        .select("_id")
        .session(session)
        .lean();
      if (!existingCode) {
        customerCode = candidate;
        break;
      }
    }
    if (!customerCode) {
      throw new ApiError(
        500,
        "Unable to allocate unique customer code. Please retry."
      );
    }
  }

  const openingBalancePaise = rupeesToPaise(input.openingBalance ?? 0);
  const creditLimitPaise = rupeesToPaise(input.creditLimit ?? 0);
  const derivedStateCode =
    input.gstin && /^\d{2}/.test(input.gstin)
      ? input.gstin.slice(0, 2)
      : input.stateCode || "27";

  const [created] = await Customer.create(
    [
      {
        customerCode,
        shopName: input.shopName,
        ownerName: input.ownerName,
        phone: input.phone,
        alternatePhone: input.alternatePhone || "",
        email: input.email || "",
        village: input.village,
        city: input.city,
        district: input.district,
        address: input.address,
        state: input.state || "Maharashtra",
        stateCode: derivedStateCode,
        pincode: input.pincode || "",
        gstin: input.gstin,
        creditLimitPaise,
        paymentTermsDays: input.paymentTermsDays ?? 15,
        openingBalancePaise,
        totalInvoicedPaise: 0,
        totalPaidPaise: 0,
        totalReturnedPaise: 0,
        outstandingBalancePaise: openingBalancePaise,
        notes: input.notes,
        isActive: input.isActive ?? true,
        createdBy: actorId,
      },
    ],
    { session }
  );

  if (openingBalancePaise !== 0) {
    await CustomerLedgerEntry.create(
      [
        {
          customerId: created._id,
          entryDate: new Date(),
          entryType: "OPENING_BALANCE",
          debitPaise: openingBalancePaise > 0 ? openingBalancePaise : 0,
          creditPaise:
            openingBalancePaise < 0 ? Math.abs(openingBalancePaise) : 0,
          runningBalancePaise: openingBalancePaise,
          referenceType: "CUSTOMER",
          referenceId: created._id,
          referenceNumber: created.customerCode,
          description: `Opening balance for ${created.shopName}`,
          createdBy: actorId,
        },
      ],
      { session }
    );
  }

  await recordAuditLog(
    {
      actor,
      action: "CUSTOMER_CREATED",
      entityType: "CUSTOMER",
      entityId: created._id.toString(),
      entityLabel: `${created.shopName} (${created.customerCode})`,
      summary: `Added wholesale retailer "${created.shopName}"${created.village ? ` (${created.village})` : ""}`,
      afterSnapshot: {
        customerCode: created.customerCode,
        shopName: created.shopName,
        ownerName: created.ownerName,
        phone: created.phone,
        village: created.village,
        city: created.city,
        district: created.district,
        openingBalancePaise,
      },
    },
    session
  );

  return serializeCustomer(created);
}

export async function updateCustomer(params: {
  id: string;
  input: Partial<CreateCustomerInput>;
  actor: { id: string; username: string; name: string; role: string };
  session: ClientSession;
}): Promise<CustomerDTO> {
  const { id, input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);

  const doc = await Customer.findOne({ _id: id, isDeleted: false }).session(
    session
  );
  if (!doc) {
    throw new ApiError(404, "Customer shop not found");
  }

  const beforeSnapshot = {
    shopName: doc.shopName,
    ownerName: doc.ownerName,
    phone: doc.phone,
    village: doc.village,
    city: doc.city,
    district: doc.district,
    openingBalancePaise: doc.openingBalancePaise,
    isActive: doc.isActive,
  };

  if (input.shopName !== undefined) doc.shopName = input.shopName;
  if (input.ownerName !== undefined) doc.ownerName = input.ownerName;
  if (input.phone !== undefined) doc.phone = input.phone;
  if (input.alternatePhone !== undefined) doc.alternatePhone = input.alternatePhone;
  if (input.email !== undefined) doc.email = input.email;
  if (input.village !== undefined) doc.village = input.village;
  if (input.city !== undefined) doc.city = input.city;
  if (input.district !== undefined) doc.district = input.district;
  if (input.address !== undefined) doc.address = input.address;
  if (input.state !== undefined) doc.state = input.state;
  if (input.stateCode !== undefined) doc.stateCode = input.stateCode;
  if (input.pincode !== undefined) doc.pincode = input.pincode;
  if (input.gstin !== undefined) {
    doc.gstin = input.gstin;
    if (/^\d{2}/.test(input.gstin) && input.stateCode === undefined) {
      doc.stateCode = input.gstin.slice(0, 2);
    }
  }
  if (input.creditLimit !== undefined) {
    doc.creditLimitPaise = rupeesToPaise(input.creditLimit);
  }
  if (input.paymentTermsDays !== undefined) {
    doc.paymentTermsDays = input.paymentTermsDays;
  }
  if (input.notes !== undefined) doc.notes = input.notes;
  if (input.isActive !== undefined) doc.isActive = input.isActive;
  doc.updatedBy = actorId;

  let openingChanged = false;
  if (input.openingBalance !== undefined) {
    const nextOpeningPaise = rupeesToPaise(input.openingBalance);
    if (nextOpeningPaise !== doc.openingBalancePaise) {
      openingChanged = true;
      doc.openingBalancePaise = nextOpeningPaise;

      // Update or replace ONLY the OPENING_BALANCE ledger row — NEVER touch invoice/payment/return history
      const existingOpening = await CustomerLedgerEntry.findOne({
        customerId: doc._id,
        entryType: "OPENING_BALANCE",
      }).session(session);

      if (nextOpeningPaise === 0) {
        if (existingOpening) {
          await CustomerLedgerEntry.deleteOne(
            { _id: existingOpening._id },
            { session }
          );
        }
      } else if (existingOpening) {
        existingOpening.debitPaise =
          nextOpeningPaise > 0 ? nextOpeningPaise : 0;
        existingOpening.creditPaise =
          nextOpeningPaise < 0 ? Math.abs(nextOpeningPaise) : 0;
        existingOpening.description = `Opening balance for ${doc.shopName}`;
        await existingOpening.save({ session });
      } else {
        await CustomerLedgerEntry.create(
          [
            {
              customerId: doc._id,
              entryDate: doc.createdAt ?? new Date(),
              entryType: "OPENING_BALANCE",
              debitPaise: nextOpeningPaise > 0 ? nextOpeningPaise : 0,
              creditPaise:
                nextOpeningPaise < 0 ? Math.abs(nextOpeningPaise) : 0,
              runningBalancePaise: nextOpeningPaise,
              referenceType: "CUSTOMER",
              referenceId: doc._id,
              referenceNumber: doc.customerCode,
              description: `Opening balance for ${doc.shopName}`,
              createdBy: actorId,
            },
          ],
          { session }
        );
      }
    }
  }

  await doc.save({ session });

  // Deterministically recalculate running balances & customer aggregates via server ledger
  const finalCustomer = openingChanged
    ? await recalculateCustomerLedger(doc._id, session, actorId)
    : doc;

  await recordAuditLog(
    {
      actor,
      action: "CUSTOMER_UPDATED",
      entityType: "CUSTOMER",
      entityId: finalCustomer._id.toString(),
      entityLabel: `${finalCustomer.shopName} (${finalCustomer.customerCode})`,
      summary: `Updated customer "${finalCustomer.shopName}"${openingChanged ? " & recalculated ledger" : ""}`,
      beforeSnapshot,
      afterSnapshot: {
        shopName: finalCustomer.shopName,
        ownerName: finalCustomer.ownerName,
        phone: finalCustomer.phone,
        village: finalCustomer.village,
        city: finalCustomer.city,
        district: finalCustomer.district,
        openingBalancePaise: finalCustomer.openingBalancePaise,
        outstandingBalancePaise: finalCustomer.outstandingBalancePaise,
        isActive: finalCustomer.isActive,
      },
    },
    session
  );

  return serializeCustomer(finalCustomer);
}

export async function getCustomerProfile(
  id: string,
  options: {
    from?: string | null;
    to?: string | null;
    entryType?: string | null;
  } = {}
): Promise<CustomerProfileDTO> {
  const customerDoc = await Customer.findOne({
    _id: id,
    isDeleted: false,
  }).lean();

  if (!customerDoc) {
    throw new ApiError(404, "Customer not found");
  }

  const custObjId = new Types.ObjectId(id);
  const dateRange = parseDateRangeFilter(options.from, options.to);

  const [invoiceDocs, paymentDocs, returnDocs, allLedgerDocs] = await Promise.all([
    SalesInvoice.find({ customerId: custObjId })
      .sort({ invoiceDate: -1, createdAt: -1 })
      .limit(300)
      .lean(),
    PaymentReceipt.find({ customerId: custObjId })
      .sort({ receiptDate: -1, createdAt: -1 })
      .limit(300)
      .lean(),
    SalesReturn.find({ customerId: custObjId })
      .sort({ returnDate: -1, createdAt: -1 })
      .limit(200)
      .lean(),
    CustomerLedgerEntry.find({ customerId: custObjId })
      .sort({ entryDate: 1, createdAt: 1, _id: 1 })
      .limit(1000)
      .lean(),
  ]);

  // Build authoritative chronological running ledger (including synthetic Opening Balance if missing)
  const sortedEntries = sortLedgerChronologically(
    allLedgerDocs as ICustomerLedgerEntry[]
  );

  const syntheticIfMissing: Array<{
    _id: string;
    customerId: string;
    entryDate: Date;
    entryType: string;
    particulars: string;
    paymentMode?: string;
    referenceType: string;
    referenceId: string;
    referenceNumber: string;
    debitPaise: number;
    creditPaise: number;
    createdAt: Date;
  }> = sortedEntries.map((entry) => ({
    _id: entry._id.toString(),
    customerId: entry.customerId.toString(),
    entryDate: entry.entryDate,
    entryType: entry.entryType,
    particulars: entry.description,
    paymentMode: entry.paymentMode,
    referenceType: entry.referenceType,
    referenceId: entry.referenceId.toString(),
    referenceNumber: entry.referenceNumber,
    debitPaise: entry.debitPaise || 0,
    creditPaise: entry.creditPaise || 0,
    createdAt: entry.createdAt,
  }));

  const hasOpeningRow = syntheticIfMissing.some(
    (row) => row.entryType === "OPENING_BALANCE"
  );
  if (!hasOpeningRow && (customerDoc.openingBalancePaise || 0) !== 0) {
    syntheticIfMissing.unshift({
      _id: `opening-${customerDoc._id.toString()}`,
      customerId: customerDoc._id.toString(),
      entryDate: customerDoc.createdAt ?? new Date(),
      entryType: "OPENING_BALANCE",
      particulars: `Opening balance for ${customerDoc.shopName}`,
      referenceType: "CUSTOMER",
      referenceId: customerDoc._id.toString(),
      referenceNumber: customerDoc.customerCode,
      debitPaise:
        customerDoc.openingBalancePaise > 0 ? customerDoc.openingBalancePaise : 0,
      creditPaise:
        customerDoc.openingBalancePaise < 0
          ? Math.abs(customerDoc.openingBalancePaise)
          : 0,
      createdAt: customerDoc.createdAt ?? new Date(),
    });
  }

  let running = 0;
  const fullLedgerRows: Array<CustomerLedgerRowDTO & { _rawDate: Date }> = [];
  for (const row of syntheticIfMissing) {
    running += row.debitPaise - row.creditPaise;
    fullLedgerRows.push({
      _id: row._id,
      customerId: row.customerId,
      entryDate: row.entryDate.toISOString(),
      entryType: row.entryType,
      particulars: row.particulars,
      paymentMode: row.paymentMode,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      referenceNumber: row.referenceNumber,
      debitPaise: row.debitPaise,
      creditPaise: row.creditPaise,
      runningBalancePaise: running,
      createdAt: row.createdAt.toISOString(),
      _rawDate: row.entryDate,
    });
  }

  const fromDate = dateRange?.$gte;
  const toDate = dateRange?.$lte;
  const entryTypeFilter =
    options.entryType && options.entryType !== "ALL"
      ? options.entryType.trim().toUpperCase()
      : null;

  let statementOpeningBalancePaise = 0;
  if (fromDate) {
    for (const r of fullLedgerRows) {
      if (r._rawDate < fromDate) {
        statementOpeningBalancePaise = r.runningBalancePaise;
      }
    }
  }

  const filteredLedgerRows: CustomerLedgerRowDTO[] = [];
  let totalDebitPaise = 0;
  let totalCreditPaise = 0;

  for (const row of fullLedgerRows) {
    if (fromDate && row._rawDate < fromDate) continue;
    if (toDate && row._rawDate > toDate) continue;
    if (entryTypeFilter && row.entryType !== entryTypeFilter) continue;

    totalDebitPaise += row.debitPaise;
    totalCreditPaise += row.creditPaise;

    const { _rawDate: _, ...cleanRow } = row;
    void _;
    filteredLedgerRows.push(cleanRow);
  }

  const statementClosingBalancePaise =
    filteredLedgerRows.length > 0
      ? filteredLedgerRows[filteredLedgerRows.length - 1].runningBalancePaise
      : statementOpeningBalancePaise;

  const allInvoices = invoiceDocs.map((inv) =>
    serializeInvoiceForCustomer(inv as ISalesInvoice)
  );
  const issuedInvoices = allInvoices.filter((inv) => inv.status === "ISSUED");
  const openInvoices = [...issuedInvoices]
    .filter((inv) => inv.balanceDuePaise > 0)
    .sort(
      (a, b) =>
        new Date(a.invoiceDate).getTime() - new Date(b.invoiceDate).getTime()
    );

  const invoicesFiltered = dateRange
    ? allInvoices.filter((inv) => {
        const d = new Date(inv.invoiceDate);
        if (dateRange.$gte && d < dateRange.$gte) return false;
        if (dateRange.$lte && d > dateRange.$lte) return false;
        return true;
      })
    : allInvoices;

  const paymentsAll = paymentDocs.map((p) =>
    serializePaymentReceipt(p as IPaymentReceipt)
  );
  const paymentsFiltered = dateRange
    ? paymentsAll.filter((p) => {
        const d = new Date(p.receiptDate);
        if (dateRange.$gte && d < dateRange.$gte) return false;
        if (dateRange.$lte && d > dateRange.$lte) return false;
        return true;
      })
    : paymentsAll;

  const returnsAll: CustomerReturnDTO[] = returnDocs.map((r) => {
    const ret = r as ISalesReturn;
    return {
      _id: ret._id.toString(),
      returnNumber: ret.returnNumber,
      salesInvoiceId: ret.salesInvoiceId?.toString(),
      originalInvoiceNumber: ret.originalInvoiceNumber || "",
      returnDate: ret.returnDate.toISOString(),
      totalReturnedPieces: ret.totalReturnedPieces,
      totalReturnPaise: ret.totalReturnPaise,
      refundMode: ret.refundMode,
      status: ret.status,
      reason: ret.reason,
      createdByName: ret.createdByName,
    };
  });

  const customerSerialized = serializeCustomer(customerDoc as ICustomer);
  // Keep authoritative server-ledger-calculated running balance on DTO
  const authoritativeOutstanding =
    fullLedgerRows.length > 0
      ? fullLedgerRows[fullLedgerRows.length - 1].runningBalancePaise
      : customerSerialized.openingBalancePaise;
  customerSerialized.outstandingBalancePaise = authoritativeOutstanding;

  const lastPurchaseDate =
    issuedInvoices.length > 0 ? issuedInvoices[0].invoiceDate : null;
  const totalShirtsPurchased = issuedInvoices.reduce(
    (sum, inv) => sum + inv.totalPieces,
    0
  );
  const totalPurchasesPaise = issuedInvoices.reduce(
    (sum, inv) => sum + inv.grandTotalPaise,
    0
  );
  const postedPayments = paymentsAll.filter((p) => p.status === "POSTED");
  const totalPaidPaise = postedPayments.reduce(
    (sum, p) => sum + p.amountPaise,
    0
  );
  const totalReturnedPaise = returnsAll
    .filter((r) => r.status === "POSTED")
    .reduce((sum, r) => sum + r.totalReturnPaise, 0);

  return {
    customer: customerSerialized,
    summary: {
      totalPurchasesPaise,
      totalPaidPaise,
      totalReturnedPaise,
      openingBalancePaise: customerSerialized.openingBalancePaise,
      outstandingBalancePaise: authoritativeOutstanding,
      totalInvoices: issuedInvoices.length,
      pendingInvoicesCount: openInvoices.length,
      totalReceiptsCount: postedPayments.length,
      totalReturnsCount: returnsAll.filter((r) => r.status === "POSTED").length,
      totalShirtsPurchased,
      lastPurchaseDate,
    },
    openInvoices,
    invoices: invoicesFiltered,
    payments: paymentsFiltered,
    returns: returnsAll,
    ledgerEntries: filteredLedgerRows,
    statementSummary: {
      openingBalancePaise: statementOpeningBalancePaise,
      totalDebitPaise,
      totalCreditPaise,
      closingBalancePaise: statementClosingBalancePaise,
      fromDate: options.from || null,
      toDate: options.to || null,
    },
  };
}

export interface RecordCustomerPaymentInput {
  receiptDate: string;
  amount: number;
  paymentMode: ReceiptPaymentMode;
  referenceNo: string;
  notes: string;
  autoAllocateFifo?: boolean;
  allocations?: Array<{
    salesInvoiceId: string;
    amount: number;
  }>;
}

export async function recordCustomerPaymentReceipt(params: {
  customerId: string;
  actor: { id: string; username: string; name: string; role: string };
  input: RecordCustomerPaymentInput;
  session: ClientSession;
}): Promise<{
  receipt: CustomerPaymentReceiptDTO;
  customer: CustomerDTO;
}> {
  const { customerId, actor, input, session } = params;
  const actorId = new Types.ObjectId(actor.id);
  const settings = await getShopSettings();

  const customer = await Customer.findOne({
    _id: customerId,
    isDeleted: false,
  }).session(session);
  if (!customer) {
    throw new ApiError(404, "Customer not found");
  }

  const receiptDate = new Date(input.receiptDate);
  if (Number.isNaN(receiptDate.getTime())) {
    throw new ApiError(400, "Invalid receipt date");
  }

  const amountPaise = rupeesToPaise(input.amount);
  if (amountPaise <= 0) {
    throw new ApiError(400, "Amount received must be greater than ₹0.00");
  }

  const allocationMap = new Map<string, number>();
  const hasExplicit = Boolean(input.allocations && input.allocations.length > 0);

  if (hasExplicit) {
    for (const row of input.allocations ?? []) {
      const allocPaise = rupeesToPaise(row.amount);
      if (allocPaise <= 0) continue;
      allocationMap.set(
        row.salesInvoiceId,
        (allocationMap.get(row.salesInvoiceId) ?? 0) + allocPaise
      );
    }
  } else if (input.autoAllocateFifo !== false) {
    const openInvoices = await SalesInvoice.find({
      customerId: customer._id,
      status: "ISSUED",
      balanceDuePaise: { $gt: 0 },
    })
      .sort({ invoiceDate: 1, createdAt: 1, _id: 1 })
      .session(session);

    let remaining = amountPaise;
    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, inv.balanceDuePaise);
      if (take > 0) {
        allocationMap.set(inv._id.toString(), take);
        remaining -= take;
      }
    }
  }

  let totalAllocatedPaise = 0;
  for (const val of allocationMap.values()) totalAllocatedPaise += val;

  if (totalAllocatedPaise > amountPaise) {
    throw new ApiError(
      400,
      `Allocated invoice total (${formatPaiseINR(totalAllocatedPaise)}) cannot exceed amount received (${formatPaiseINR(amountPaise)})`
    );
  }

  const appliedAllocations: Array<{
    salesInvoiceId: Types.ObjectId;
    invoiceNumber: string;
    allocatedPaise: number;
  }> = [];

  for (const [invId, allocPaise] of allocationMap.entries()) {
    const updatedInvoice = await SalesInvoice.findOneAndUpdate(
      {
        _id: invId,
        customerId: customer._id,
        status: "ISSUED",
        balanceDuePaise: { $gte: allocPaise },
      },
      {
        $inc: {
          paidAmountPaise: allocPaise,
          balanceDuePaise: -allocPaise,
        },
      },
      { returnDocument: "after", session }
    );

    if (!updatedInvoice) {
      const existing = await SalesInvoice.findOne({
        _id: invId,
        customerId: customer._id,
      }).session(session);

      if (!existing) {
        throw new ApiError(
          404,
          "Selected invoice does not belong to this customer"
        );
      }
      if (existing.status !== "ISSUED") {
        throw new ApiError(
          400,
          `Invoice ${existing.invoiceNumber} is cancelled and cannot accept payment`
        );
      }
      throw new ApiError(
        400,
        `Allocation (${formatPaiseINR(allocPaise)}) exceeds pending due (${formatPaiseINR(existing.balanceDuePaise)}) on ${existing.invoiceNumber}`
      );
    }

    const nextPaymentStatus =
      updatedInvoice.balanceDuePaise === 0
        ? "PAID"
        : updatedInvoice.paidAmountPaise > 0
          ? "PARTIAL"
          : "UNPAID";

    if (updatedInvoice.paymentStatus !== nextPaymentStatus) {
      await SalesInvoice.updateOne(
        { _id: updatedInvoice._id },
        { $set: { paymentStatus: nextPaymentStatus } },
        { session }
      );
    }

    appliedAllocations.push({
      salesInvoiceId: updatedInvoice._id,
      invoiceNumber: updatedInvoice.invoiceNumber,
      allocatedPaise: allocPaise,
    });
  }

  const unallocatedPaise = amountPaise - totalAllocatedPaise;
  const receiptNumber = await getNextSequence(
    "PAYMENT_RECEIPT",
    settings.receiptPrefix || "RCP",
    session
  );

  const [createdReceipt] = await PaymentReceipt.create(
    [
      {
        receiptNumber,
        customerId: customer._id,
        customerName: customer.shopName,
        receiptDate,
        amountPaise,
        paymentMode: input.paymentMode,
        referenceNo: input.referenceNo,
        allocations: appliedAllocations,
        unallocatedPaise,
        status: "POSTED",
        notes: input.notes,
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  const invRefs = appliedAllocations.map((a) => a.invoiceNumber).join(", ");
  const modeLabel = input.paymentMode.replaceAll("_", " ");
  const refPart = input.referenceNo ? ` • Ref: ${input.referenceNo}` : "";
  const allocPart = invRefs ? ` toward ${invRefs}` : " (On-Account)";
  const remarksPart = input.notes ? ` — ${input.notes}` : "";

  await CustomerLedgerEntry.create(
    [
      {
        customerId: customer._id,
        entryDate: receiptDate,
        entryType: "PAYMENT_RECEIPT",
        debitPaise: 0,
        creditPaise: amountPaise,
        runningBalancePaise: 0, // recalculated immediately below
        paymentMode: input.paymentMode,
        referenceType: "PAYMENT_RECEIPT",
        referenceId: createdReceipt._id,
        referenceNumber: receiptNumber,
        description: `Payment ${receiptNumber} (${modeLabel})${allocPart}${refPart}${remarksPart}`,
        createdBy: actorId,
      },
    ],
    { session }
  );

  const updatedCustomer = await recalculateCustomerLedger(
    customer._id,
    session,
    actorId
  );

  await recordAuditLog(
    {
      actor,
      action: "PAYMENT_RECEIPT_RECORDED",
      entityType: "PAYMENT_RECEIPT",
      entityId: createdReceipt._id.toString(),
      entityLabel: receiptNumber,
      summary: `Received ${formatPaiseINR(amountPaise)} from ${customer.shopName} via ${modeLabel} (${receiptNumber})`,
      metadata: {
        customerId: customer._id.toString(),
        amountPaise,
        paymentMode: input.paymentMode,
        allocations: appliedAllocations.map((a) => ({
          invoiceNumber: a.invoiceNumber,
          allocatedPaise: a.allocatedPaise,
        })),
        outstandingBalancePaise: updatedCustomer.outstandingBalancePaise,
      },
    },
    session
  );

  return {
    receipt: serializePaymentReceipt(createdReceipt as IPaymentReceipt),
    customer: serializeCustomer(updatedCustomer),
  };
}

function csvCell(val: string | number): string {
  const raw = String(val ?? "");
  // Guard against spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function paiseToDecimalString(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function buildCustomerStatementCsv(
  profile: CustomerProfileDTO,
  companyName: string
): string {
  const { customer, ledgerEntries, statementSummary } = profile;
  const lines: string[] = [];

  lines.push([csvCell(companyName), csvCell("Customer Account Statement")].join(","));
  lines.push(
    [
      csvCell("Customer Shop"),
      csvCell(`${customer.shopName} (${customer.customerCode})`),
      csvCell("Owner"),
      csvCell(customer.ownerName || "-"),
    ].join(",")
  );
  lines.push(
    [
      csvCell("Mobile"),
      csvCell(customer.phone),
      csvCell("Location"),
      csvCell(
        [customer.village, customer.city, customer.district]
          .filter(Boolean)
          .join(", ") || "-"
      ),
    ].join(",")
  );
  lines.push(
    [
      csvCell("GSTIN"),
      csvCell(customer.gstin || "Unregistered"),
      csvCell("Period"),
      csvCell(
        statementSummary.fromDate || statementSummary.toDate
          ? `${statementSummary.fromDate || "Start"} to ${statementSummary.toDate || "Today"}`
          : "All Transactions"
      ),
    ].join(",")
  );
  lines.push("");

  lines.push(
    [
      csvCell("Date"),
      csvCell("Voucher / Ref"),
      csvCell("Entry Type"),
      csvCell("Particulars"),
      csvCell("Debit (INR)"),
      csvCell("Credit (INR)"),
      csvCell("Running Balance (INR)"),
    ].join(",")
  );

  if (statementSummary.fromDate) {
    lines.push(
      [
        csvCell(statementSummary.fromDate),
        csvCell("B/F"),
        csvCell("BROUGHT_FORWARD"),
        csvCell("Balance brought forward before period start"),
        csvCell("0.00"),
        csvCell("0.00"),
        csvCell(paiseToDecimalString(statementSummary.openingBalancePaise)),
      ].join(",")
    );
  }

  for (const row of ledgerEntries) {
    lines.push(
      [
        csvCell(formatDate(row.entryDate)),
        csvCell(row.referenceNumber),
        csvCell(row.entryType.replaceAll("_", " ")),
        csvCell(row.particulars),
        csvCell(paiseToDecimalString(row.debitPaise)),
        csvCell(paiseToDecimalString(row.creditPaise)),
        csvCell(paiseToDecimalString(row.runningBalancePaise)),
      ].join(",")
    );
  }

  lines.push("");
  lines.push(
    [
      csvCell(""),
      csvCell(""),
      csvCell("TOTALS"),
      csvCell("Statement Period Totals & Closing Balance"),
      csvCell(paiseToDecimalString(statementSummary.totalDebitPaise)),
      csvCell(paiseToDecimalString(statementSummary.totalCreditPaise)),
      csvCell(paiseToDecimalString(statementSummary.closingBalancePaise)),
    ].join(",")
  );

  return `\uFEFF${lines.join("\r\n")}`;
}
