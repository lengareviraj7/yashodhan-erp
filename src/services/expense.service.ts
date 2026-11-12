import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { formatDate, formatPaiseINR, rupeesToPaise } from "@/lib/format";
import {
  EXPENSE_CATEGORY_ITEMS,
  buildCsvDocument,
  getExpenseCategoryLabel,
  normalizeExpenseCategory,
  paiseToDecimalString,
  type CanonicalExpenseCategory,
} from "@/lib/accounting/constants";
import {
  buildDateMatch,
  resolveAccountingDateRange,
  type ResolvedAccountingDateRange,
} from "@/lib/accounting/date-ranges";
import { escapeRegex } from "@/lib/validation/common";
import type {
  CreateExpenseInput,
  ExpenseCorrectionInput,
} from "@/lib/validation/accounting";
import {
  Expense,
  type ExpenseCategory,
  type ExpenseEntryType,
  type ExpensePaymentMode,
  type ExpenseStatus,
  type IExpense,
} from "@/models/Expense";
import { getNextSequence } from "@/models/InvoiceCounter";
import { AuditLog, recordAuditLog } from "@/models/AuditLog";

export interface ExpenseActor {
  id: string;
  username: string;
  name: string;
  role: string;
}

export interface ExpenseDTO {
  _id: string;
  expenseNumber: string;
  category: CanonicalExpenseCategory;
  rawCategory: ExpenseCategory;
  categoryLabel: string;
  title: string;
  description: string;
  expenseDate: string;
  amountPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  paymentMode: ExpensePaymentMode;
  paidTo: string;
  referenceNo: string;
  attachmentUrl: string;
  attachmentName: string;
  entryType: ExpenseEntryType;
  parentExpenseId?: string;
  parentExpenseNumber?: string;
  correctionReason?: string;
  supersededByExpenseId?: string;
  supersededByExpenseNumber?: string;
  status: ExpenseStatus;
  cancelledAt?: string;
  cancelReason?: string;
  createdByName: string;
  createdAt: string;
}

export interface ExpenseCategoryBreakdownDTO {
  category: CanonicalExpenseCategory;
  label: string;
  voucherCount: number;
  amountPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  sharePct: number;
}

export interface ExpenseAuditEntryDTO {
  _id: string;
  action: string;
  entityLabel: string;
  summary: string;
  actorName: string;
  actorUsername: string;
  createdAt: string;
}

export interface ExpenseListResultDTO {
  dateRange: {
    preset: ResolvedAccountingDateRange["preset"];
    fromDateStr: string;
    toDateStr: string;
    label: string;
  };
  summary: {
    activeCount: number;
    cancelledCount: number;
    correctionCount: number;
    totalOperatingExpensesPaise: number;
    totalGstPaise: number;
    totalOutflowPaise: number;
    cashPaise: number;
    digitalBankPaise: number;
  };
  categoryBreakdown: ExpenseCategoryBreakdownDTO[];
  expenses: ExpenseDTO[];
  recentAuditLogs: ExpenseAuditEntryDTO[];
}

function parseExpenseDate(rawDate: string): Date {
  const clean = rawDate.trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T00:00:00.000Z`)
    : new Date(clean);
  if (Number.isNaN(d.getTime())) {
    throw new ApiError(400, "Invalid expense date");
  }
  return d;
}

export function serializeExpense(doc: IExpense): ExpenseDTO {
  const normalized = normalizeExpenseCategory(doc.category);
  return {
    _id: doc._id.toString(),
    expenseNumber: doc.expenseNumber,
    category: normalized,
    rawCategory: doc.category,
    categoryLabel: getExpenseCategoryLabel(normalized),
    title: doc.title,
    description: doc.description || "",
    expenseDate: doc.expenseDate.toISOString(),
    amountPaise: doc.amountPaise,
    gstAmountPaise: doc.gstAmountPaise ?? 0,
    totalAmountPaise: doc.totalAmountPaise,
    paymentMode: doc.paymentMode,
    paidTo: doc.paidTo || "",
    referenceNo: doc.referenceNo || "",
    attachmentUrl: doc.attachmentUrl || "",
    attachmentName: doc.attachmentName || "",
    entryType: doc.entryType ?? "EXPENSE",
    parentExpenseId: doc.parentExpenseId?.toString(),
    parentExpenseNumber: doc.parentExpenseNumber,
    correctionReason: doc.correctionReason,
    supersededByExpenseId: doc.supersededByExpenseId?.toString(),
    supersededByExpenseNumber: doc.supersededByExpenseNumber,
    status: doc.status,
    cancelledAt: doc.cancelledAt?.toISOString(),
    cancelReason: doc.cancelReason,
    createdByName: doc.createdByName,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function listExpenses(params?: {
  category?: string;
  paymentMode?: string;
  status?: string;
  search?: string;
  preset?: string;
  from?: string;
  to?: string;
  limit?: number;
  includeAuditLogs?: boolean;
}): Promise<ExpenseListResultDTO> {
  const resolvedRange = resolveAccountingDateRange({
    preset: params?.preset,
    from: params?.from,
    to: params?.to,
    defaultPreset: "THIS_MONTH",
  });

  const dateFilter = buildDateMatch(resolvedRange);
  const query: Record<string, unknown> = {};
  if (dateFilter) {
    query.expenseDate = dateFilter;
  }

  if (params?.category && params.category !== "ALL") {
    const normalized = normalizeExpenseCategory(params.category);
    if (normalized === "REPAIRS") {
      query.category = { $in: ["REPAIRS", "MAINTENANCE"] };
    } else {
      query.category = normalized;
    }
  }

  if (params?.paymentMode && params.paymentMode !== "ALL") {
    query.paymentMode = params.paymentMode;
  }

  if (params?.status && params.status !== "ALL") {
    query.status = params.status;
  }

  const cleanSearch = params?.search?.trim() ?? "";
  if (cleanSearch.length > 0) {
    const regex = new RegExp(escapeRegex(cleanSearch.slice(0, 80)), "i");
    query.$or = [
      { expenseNumber: regex },
      { title: regex },
      { description: regex },
      { paidTo: regex },
      { referenceNo: regex },
      { parentExpenseNumber: regex },
    ];
  }

  // Summary & category breakdown always reflect period + optional search/payment filters,
  // independent of status filter unless filtered specifically, keeping active POSTED totals accurate.
  const summaryMatch: Record<string, unknown> = { ...query };
  delete summaryMatch.status;

  const limit = Math.min(500, Math.max(1, params?.limit ?? 200));

  const [docs, summaryDocs, recentAudits] = await Promise.all([
    Expense.find(query)
      .sort({ expenseDate: -1, createdAt: -1 })
      .limit(limit)
      .lean(),
    Expense.find(summaryMatch)
      .select("category amountPaise gstAmountPaise totalAmountPaise paymentMode status entryType")
      .lean(),
    params?.includeAuditLogs === false
      ? Promise.resolve([])
      : AuditLog.find({ entityType: "EXPENSE" })
          .sort({ createdAt: -1 })
          .limit(12)
          .lean(),
  ]);

  let activeCount = 0;
  let cancelledCount = 0;
  let correctionCount = 0;
  let totalOperatingExpensesPaise = 0;
  let totalGstPaise = 0;
  let totalOutflowPaise = 0;
  let cashPaise = 0;
  let digitalBankPaise = 0;

  const catTotals = new Map<
    CanonicalExpenseCategory,
    { voucherCount: number; amountPaise: number; gstAmountPaise: number; totalAmountPaise: number }
  >();
  for (const item of EXPENSE_CATEGORY_ITEMS) {
    catTotals.set(item.value, {
      voucherCount: 0,
      amountPaise: 0,
      gstAmountPaise: 0,
      totalAmountPaise: 0,
    });
  }

  for (const row of summaryDocs) {
    if (row.status === "CANCELLED") {
      cancelledCount += 1;
      continue;
    }
    activeCount += 1;
    if (row.entryType === "CORRECTION") {
      correctionCount += 1;
    }
    const amt = row.amountPaise ?? 0;
    const gst = row.gstAmountPaise ?? 0;
    const tot = row.totalAmountPaise ?? amt + gst;

    totalOperatingExpensesPaise += amt;
    totalGstPaise += gst;
    totalOutflowPaise += tot;

    if (row.paymentMode === "CASH") {
      cashPaise += tot;
    } else {
      digitalBankPaise += tot;
    }

    const cat = normalizeExpenseCategory(row.category);
    const bucket = catTotals.get(cat);
    if (bucket) {
      bucket.voucherCount += 1;
      bucket.amountPaise += amt;
      bucket.gstAmountPaise += gst;
      bucket.totalAmountPaise += tot;
    }
  }

  const categoryBreakdown: ExpenseCategoryBreakdownDTO[] = EXPENSE_CATEGORY_ITEMS.map(
    (item) => {
      const bucket = catTotals.get(item.value)!;
      const sharePct =
        totalOperatingExpensesPaise > 0
          ? Math.round((bucket.amountPaise / totalOperatingExpensesPaise) * 1000) / 10
          : 0;
      return {
        category: item.value,
        label: item.label,
        voucherCount: bucket.voucherCount,
        amountPaise: bucket.amountPaise,
        gstAmountPaise: bucket.gstAmountPaise,
        totalAmountPaise: bucket.totalAmountPaise,
        sharePct,
      };
    }
  );

  return {
    dateRange: {
      preset: resolvedRange.preset,
      fromDateStr: resolvedRange.fromDateStr,
      toDateStr: resolvedRange.toDateStr,
      label: resolvedRange.label,
    },
    summary: {
      activeCount,
      cancelledCount,
      correctionCount,
      totalOperatingExpensesPaise,
      totalGstPaise,
      totalOutflowPaise,
      cashPaise,
      digitalBankPaise,
    },
    categoryBreakdown,
    expenses: docs.map((d) => serializeExpense(d as IExpense)),
    recentAuditLogs: recentAudits.map((log) => ({
      _id: log._id.toString(),
      action: log.action,
      entityLabel: log.entityLabel || "",
      summary: log.summary,
      actorName: log.actorName,
      actorUsername: log.actorUsername,
      createdAt: log.createdAt.toISOString(),
    })),
  };
}

export async function createExpense(params: {
  input: CreateExpenseInput;
  actor: ExpenseActor;
  session: ClientSession;
}): Promise<ExpenseDTO> {
  const { input, actor, session } = params;
  const amountPaise = rupeesToPaise(input.amount);
  const gstAmountPaise = rupeesToPaise(input.gstAmount ?? 0);

  if (amountPaise <= 0) {
    throw new ApiError(400, "Expense amount must be greater than zero");
  }

  const expenseDate = parseExpenseDate(input.expenseDate);
  const category = normalizeExpenseCategory(input.category);
  const categoryLabel = getExpenseCategoryLabel(category);
  const title =
    input.title?.trim() ||
    (input.paidTo?.trim()
      ? `${categoryLabel} — ${input.paidTo.trim()}`
      : categoryLabel);

  const expenseNumber = await getNextSequence("EXPENSE", "EXP", session);

  const [created] = await Expense.create(
    [
      {
        expenseNumber,
        category,
        title,
        description: input.description?.trim() ?? "",
        expenseDate,
        amountPaise,
        gstAmountPaise,
        totalAmountPaise: amountPaise + gstAmountPaise,
        paymentMode: input.paymentMode,
        paidTo: input.paidTo?.trim() ?? "",
        referenceNo: input.referenceNo?.trim() ?? "",
        attachmentUrl: input.attachmentUrl?.trim() ?? "",
        attachmentName: input.attachmentName?.trim() ?? "",
        entryType: "EXPENSE",
        status: "POSTED",
        createdBy: new Types.ObjectId(actor.id),
        createdByName: actor.name,
      },
    ],
    { session }
  );

  await recordAuditLog(
    {
      actor,
      action: "EXPENSE_CREATED",
      entityType: "EXPENSE",
      entityId: created._id.toString(),
      entityLabel: created.expenseNumber,
      summary: `Recorded ${categoryLabel} expense ${created.expenseNumber} for ${formatPaiseINR(created.amountPaise)} (${created.paymentMode})`,
      afterSnapshot: {
        expenseNumber: created.expenseNumber,
        category: created.category,
        title: created.title,
        expenseDate: created.expenseDate.toISOString(),
        amountPaise: created.amountPaise,
        gstAmountPaise: created.gstAmountPaise,
        totalAmountPaise: created.totalAmountPaise,
        paymentMode: created.paymentMode,
        paidTo: created.paidTo,
        referenceNo: created.referenceNo,
        hasAttachment: Boolean(created.attachmentUrl),
      },
    },
    session
  );

  return serializeExpense(created);
}

export async function applyExpenseCorrection(params: {
  expenseId: string;
  input: ExpenseCorrectionInput;
  actor: ExpenseActor;
  session: ClientSession;
}): Promise<{
  original: ExpenseDTO;
  replacement: ExpenseDTO | null;
}> {
  const { expenseId, input, actor, session } = params;
  if (!Types.ObjectId.isValid(expenseId)) {
    throw new ApiError(400, "Invalid expense ID");
  }

  const original = await Expense.findById(expenseId).session(session);
  if (!original) {
    throw new ApiError(404, "Expense voucher not found");
  }
  if (original.status === "CANCELLED") {
    throw new ApiError(
      409,
      `Expense ${original.expenseNumber} is already reversed or superseded`
    );
  }

  const beforeSnapshot = {
    expenseNumber: original.expenseNumber,
    category: original.category,
    title: original.title,
    description: original.description,
    expenseDate: original.expenseDate.toISOString(),
    amountPaise: original.amountPaise,
    gstAmountPaise: original.gstAmountPaise,
    totalAmountPaise: original.totalAmountPaise,
    paymentMode: original.paymentMode,
    paidTo: original.paidTo,
    referenceNo: original.referenceNo,
    status: original.status,
  };

  if (input.mode === "REVERSE") {
    original.status = "CANCELLED";
    original.cancelledAt = new Date();
    original.cancelledBy = new Types.ObjectId(actor.id);
    original.cancelReason = input.reason.trim();
    await original.save({ session });

    await recordAuditLog(
      {
        actor,
        action: "EXPENSE_REVERSED",
        entityType: "EXPENSE",
        entityId: original._id.toString(),
        entityLabel: original.expenseNumber,
        summary: `Reversed expense ${original.expenseNumber} (${formatPaiseINR(original.amountPaise)}): ${input.reason.trim()}`,
        beforeSnapshot,
        afterSnapshot: {
          ...beforeSnapshot,
          status: "CANCELLED",
          cancelReason: original.cancelReason,
        },
        metadata: {
          mode: "REVERSE",
          reason: input.reason.trim(),
        },
      },
      session
    );

    return {
      original: serializeExpense(original),
      replacement: null,
    };
  }

  // Controlled Correction Entry: supersede original cleanly without mutating original amounts/fields,
  // and post a linked correction voucher with full audit trail.
  const newCategory = normalizeExpenseCategory(
    input.category ?? original.category
  );
  const categoryLabel = getExpenseCategoryLabel(newCategory);
  const newAmountPaise = rupeesToPaise(input.amount ?? original.amountPaise / 100);
  const newGstPaise = rupeesToPaise(
    input.gstAmount ?? original.gstAmountPaise / 100
  );
  if (newAmountPaise <= 0) {
    throw new ApiError(400, "Corrected expense amount must be greater than zero");
  }

  const newDate = input.expenseDate
    ? parseExpenseDate(input.expenseDate)
    : original.expenseDate;
  const newPaymentMode = input.paymentMode ?? original.paymentMode;
  const newPaidTo =
    input.paidTo !== undefined ? input.paidTo.trim() : original.paidTo;
  const newRefNo =
    input.referenceNo !== undefined
      ? input.referenceNo.trim()
      : original.referenceNo;
  const newDescription =
    input.description !== undefined
      ? input.description.trim()
      : original.description;
  const newAttachmentUrl =
    input.attachmentUrl !== undefined
      ? input.attachmentUrl.trim()
      : original.attachmentUrl;
  const newAttachmentName =
    input.attachmentName !== undefined
      ? input.attachmentName.trim()
      : original.attachmentName;
  const newTitle =
    input.title?.trim() ||
    (newPaidTo ? `${categoryLabel} — ${newPaidTo}` : categoryLabel);

  const replacementNumber = await getNextSequence("EXPENSE", "EXP", session);

  const [replacement] = await Expense.create(
    [
      {
        expenseNumber: replacementNumber,
        category: newCategory,
        title: newTitle,
        description: newDescription,
        expenseDate: newDate,
        amountPaise: newAmountPaise,
        gstAmountPaise: newGstPaise,
        totalAmountPaise: newAmountPaise + newGstPaise,
        paymentMode: newPaymentMode,
        paidTo: newPaidTo,
        referenceNo: newRefNo,
        attachmentUrl: newAttachmentUrl,
        attachmentName: newAttachmentName,
        entryType: "CORRECTION",
        parentExpenseId: original._id,
        parentExpenseNumber: original.expenseNumber,
        correctionReason: input.reason.trim(),
        status: "POSTED",
        createdBy: new Types.ObjectId(actor.id),
        createdByName: actor.name,
      },
    ],
    { session }
  );

  original.status = "CANCELLED";
  original.cancelledAt = new Date();
  original.cancelledBy = new Types.ObjectId(actor.id);
  original.cancelReason = `Superseded by ${replacementNumber}: ${input.reason.trim()}`;
  original.supersededByExpenseId = replacement._id;
  original.supersededByExpenseNumber = replacementNumber;
  await original.save({ session });

  await recordAuditLog(
    {
      actor,
      action: "EXPENSE_CORRECTED",
      entityType: "EXPENSE",
      entityId: replacement._id.toString(),
      entityLabel: replacement.expenseNumber,
      summary: `Corrected ${original.expenseNumber} (${formatPaiseINR(original.amountPaise)}) → ${replacement.expenseNumber} (${formatPaiseINR(replacement.amountPaise)}): ${input.reason.trim()}`,
      beforeSnapshot,
      afterSnapshot: {
        expenseNumber: replacement.expenseNumber,
        parentExpenseNumber: original.expenseNumber,
        category: replacement.category,
        title: replacement.title,
        expenseDate: replacement.expenseDate.toISOString(),
        amountPaise: replacement.amountPaise,
        gstAmountPaise: replacement.gstAmountPaise,
        totalAmountPaise: replacement.totalAmountPaise,
        paymentMode: replacement.paymentMode,
        paidTo: replacement.paidTo,
        referenceNo: replacement.referenceNo,
        correctionReason: replacement.correctionReason,
      },
      metadata: {
        mode: "CORRECT",
        originalExpenseId: original._id.toString(),
        originalExpenseNumber: original.expenseNumber,
        replacementExpenseId: replacement._id.toString(),
        replacementExpenseNumber: replacement.expenseNumber,
        reason: input.reason.trim(),
      },
    },
    session
  );

  return {
    original: serializeExpense(original),
    replacement: serializeExpense(replacement),
  };
}

export function buildExpensesCsv(expenses: ExpenseDTO[]): string {
  const headers = [
    "Voucher Number",
    "Date",
    "Entry Type",
    "Category",
    "Title",
    "Paid To",
    "Payment Method",
    "Reference No",
    "Base Expense (INR)",
    "GST (INR)",
    "Total Paid (INR)",
    "Status",
    "Parent / Superseded Ref",
    "Description / Reason",
    "Recorded By",
  ];

  const rows = expenses.map((e) => [
    e.expenseNumber,
    formatDate(e.expenseDate),
    e.entryType,
    e.categoryLabel,
    e.title,
    e.paidTo || "-",
    e.paymentMode,
    e.referenceNo || "-",
    paiseToDecimalString(e.amountPaise),
    paiseToDecimalString(e.gstAmountPaise),
    paiseToDecimalString(e.totalAmountPaise),
    e.status,
    e.parentExpenseNumber
      ? `Corrects ${e.parentExpenseNumber}`
      : e.supersededByExpenseNumber
        ? `Superseded by ${e.supersededByExpenseNumber}`
        : "-",
    e.correctionReason || e.cancelReason || e.description || "-",
    e.createdByName,
  ]);

  return buildCsvDocument(headers, rows);
}
