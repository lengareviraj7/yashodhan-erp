"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Wallet,
  Plus,
  Download,
  Search,
  History,
  FileText,
  Paperclip,
  Eye,
  RotateCcw,
  ShieldAlert,
  IndianRupee,
  BarChart3,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  ACCOUNTING_DATE_PRESETS,
  EXPENSE_CATEGORY_ITEMS,
  EXPENSE_PAYMENT_MODE_ITEMS,
  type AccountingDatePreset,
  type CanonicalExpenseCategory,
  type ExpensePaymentModeValue,
} from "@/lib/accounting/constants";
import { formatDate, formatDateTime, formatPaiseINR, toISODateInput } from "@/lib/format";
import type {
  ExpenseDTO,
  ExpenseListResultDTO,
} from "@/services/expense.service";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ExpensesClientProps {
  initialData: ExpenseListResultDTO;
  canManageExpenses: boolean;
  canViewReports: boolean;
}

const MAX_UPLOAD_BYTES = 400 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "application/pdf",
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read receipt file"));
    };
    reader.onerror = () => reject(new Error("Failed to read receipt file"));
    reader.readAsDataURL(file);
  });
}

export function ExpensesClient({
  initialData,
  canManageExpenses,
  canViewReports,
}: ExpensesClientProps) {
  const [data, setData] = useState<ExpenseListResultDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [preset, setPreset] = useState<AccountingDatePreset>(
    initialData.dateRange.preset
  );
  const [fromDate, setFromDate] = useState(initialData.dateRange.fromDateStr);
  const [toDate, setToDate] = useState(initialData.dateRange.toDateStr);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [paymentModeFilter, setPaymentModeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Create Expense Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formCategory, setFormCategory] =
    useState<CanonicalExpenseCategory>("TRANSPORT_FREIGHT");
  const [formAmount, setFormAmount] = useState("");
  const [formGstAmount, setFormGstAmount] = useState("0");
  const [formDate, setFormDate] = useState(toISODateInput());
  const [formPaymentMode, setFormPaymentMode] =
    useState<ExpensePaymentModeValue>("CASH");
  const [formTitle, setFormTitle] = useState("");
  const [formPaidTo, setFormPaidTo] = useState("");
  const [formReferenceNo, setFormReferenceNo] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formAttachmentUrl, setFormAttachmentUrl] = useState("");
  const [formAttachmentName, setFormAttachmentName] = useState("");

  // Controlled Correction / Reversal Modal
  const [correctTarget, setCorrectTarget] = useState<ExpenseDTO | null>(null);
  const [correctMode, setCorrectMode] = useState<"CORRECT" | "REVERSE">(
    "CORRECT"
  );
  const [correctReason, setCorrectReason] = useState("");
  const [correctCategory, setCorrectCategory] =
    useState<CanonicalExpenseCategory>("OTHER");
  const [correctAmount, setCorrectAmount] = useState("");
  const [correctGstAmount, setCorrectGstAmount] = useState("0");
  const [correctDate, setCorrectDate] = useState("");
  const [correctPaymentMode, setCorrectPaymentMode] =
    useState<ExpensePaymentModeValue>("CASH");
  const [correctTitle, setCorrectTitle] = useState("");
  const [correctPaidTo, setCorrectPaidTo] = useState("");
  const [correctReferenceNo, setCorrectReferenceNo] = useState("");
  const [correctDescription, setCorrectDescription] = useState("");
  const [correctSubmitting, setCorrectSubmitting] = useState(false);
  const [correctError, setCorrectError] = useState<string | null>(null);

  // Attachment Preview Modal
  const [previewExpense, setPreviewExpense] = useState<ExpenseDTO | null>(null);

  async function refreshExpenses(overrides?: {
    preset?: AccountingDatePreset;
    from?: string;
    to?: string;
    category?: string;
    paymentMode?: string;
    status?: string;
    search?: string;
  }) {
    const p = overrides?.preset ?? preset;
    const f = overrides?.from ?? fromDate;
    const t = overrides?.to ?? toDate;
    const c = overrides?.category ?? categoryFilter;
    const pm = overrides?.paymentMode ?? paymentModeFilter;
    const st = overrides?.status ?? statusFilter;
    const q = overrides?.search ?? searchQuery;

    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      qs.set("preset", p);
      if (p === "CUSTOM") {
        if (f) qs.set("from", f);
        if (t) qs.set("to", t);
      }
      if (c !== "ALL") qs.set("category", c);
      if (pm !== "ALL") qs.set("paymentMode", pm);
      if (st !== "ALL") qs.set("status", st);
      if (q.trim()) qs.set("search", q.trim());

      const res = await fetch(`/api/expenses?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load expenses");
      }
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load expenses");
    } finally {
      setLoading(false);
    }
  }

  function handlePresetChange(nextPreset: AccountingDatePreset) {
    setPreset(nextPreset);
    if (nextPreset !== "CUSTOM") {
      void refreshExpenses({ preset: nextPreset });
    }
  }

  async function handleReceiptFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFormError("Only PNG, JPEG, WEBP images or PDF receipts are supported.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError("Receipt file must be smaller than 400 KB.");
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setFormAttachmentUrl(dataUrl);
      setFormAttachmentName(file.name.slice(0, 140));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to read file");
    }
  }

  function resetCreateForm() {
    setFormCategory("TRANSPORT_FREIGHT");
    setFormAmount("");
    setFormGstAmount("0");
    setFormDate(toISODateInput());
    setFormPaymentMode("CASH");
    setFormTitle("");
    setFormPaidTo("");
    setFormReferenceNo("");
    setFormDescription("");
    setFormAttachmentUrl("");
    setFormAttachmentName("");
    setFormError(null);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(formAmount);
    const parsedGst = Number(formGstAmount || "0");
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Enter a valid expense amount greater than ₹0.");
      return;
    }
    if (!Number.isFinite(parsedGst) || parsedGst < 0) {
      setFormError("GST amount cannot be negative.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: formCategory,
          title: formTitle.trim() || undefined,
          description: formDescription.trim(),
          expenseDate: formDate,
          amount: parsedAmount,
          gstAmount: parsedGst,
          paymentMode: formPaymentMode,
          paidTo: formPaidTo.trim(),
          referenceNo: formReferenceNo.trim(),
          attachmentUrl: formAttachmentUrl.trim(),
          attachmentName: formAttachmentName.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Could not record expense");
      }
      setCreateOpen(false);
      resetCreateForm();
      await refreshExpenses();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not record expense"
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openCorrectionDialog(expense: ExpenseDTO) {
    setCorrectTarget(expense);
    setCorrectMode("CORRECT");
    setCorrectReason("");
    setCorrectCategory(expense.category);
    setCorrectAmount((expense.amountPaise / 100).toString());
    setCorrectGstAmount((expense.gstAmountPaise / 100).toString());
    setCorrectDate(expense.expenseDate.slice(0, 10));
    setCorrectPaymentMode(expense.paymentMode);
    setCorrectTitle(expense.title);
    setCorrectPaidTo(expense.paidTo);
    setCorrectReferenceNo(expense.referenceNo);
    setCorrectDescription(expense.description);
    setCorrectError(null);
  }

  async function handleCorrectionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    setCorrectError(null);

    if (correctReason.trim().length < 5) {
      setCorrectError(
        "Please provide an audit reason of at least 5 characters."
      );
      return;
    }

    const payload: Record<string, unknown> = {
      mode: correctMode,
      reason: correctReason.trim(),
    };

    if (correctMode === "CORRECT") {
      const amt = Number(correctAmount);
      const gst = Number(correctGstAmount || "0");
      if (!Number.isFinite(amt) || amt <= 0) {
        setCorrectError("Corrected amount must be greater than ₹0.");
        return;
      }
      payload.category = correctCategory;
      payload.amount = amt;
      payload.gstAmount = Number.isFinite(gst) && gst >= 0 ? gst : 0;
      payload.expenseDate = correctDate;
      payload.paymentMode = correctPaymentMode;
      payload.title = correctTitle.trim() || undefined;
      payload.paidTo = correctPaidTo.trim();
      payload.referenceNo = correctReferenceNo.trim();
      payload.description = correctDescription.trim();
    }

    setCorrectSubmitting(true);
    try {
      const res = await fetch(`/api/expenses/${correctTarget._id}/correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to post correction");
      }
      setCorrectTarget(null);
      await refreshExpenses();
    } catch (err) {
      setCorrectError(
        err instanceof Error ? err.message : "Failed to post correction"
      );
    } finally {
      setCorrectSubmitting(false);
    }
  }

  const exportUrl = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("preset", preset);
    if (preset === "CUSTOM") {
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
    }
    if (categoryFilter !== "ALL") qs.set("category", categoryFilter);
    if (paymentModeFilter !== "ALL") qs.set("paymentMode", paymentModeFilter);
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (searchQuery.trim()) qs.set("search", searchQuery.trim());
    return `/api/expenses/export?${qs.toString()}`;
  }, [
    preset,
    fromDate,
    toDate,
    categoryFilter,
    paymentModeFilter,
    statusFilter,
    searchQuery,
  ]);

  const formPreviewTotalRupees = useMemo(() => {
    const a = Number(formAmount);
    const g = Number(formGstAmount || "0");
    return (Number.isFinite(a) ? a : 0) + (Number.isFinite(g) ? g : 0);
  }, [formAmount, formGstAmount]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operating Expenses & Vouchers"
        description="Record daily business overheads with controlled correction entries, receipt proof, and immutable audit logs."
        actions={
          <>
            {canViewReports && (
              <Button asChild variant="outline" size="sm">
                <Link href="/reports">
                  <BarChart3 className="h-4 w-4 text-[#2787C9]" />
                  P&L & Reports
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <a href={exportUrl}>
                <Download className="h-4 w-4 text-[#718096]" />
                Export CSV
              </a>
            </Button>
            {canManageExpenses && (
              <Button
                size="sm"
                onClick={() => {
                  resetCreateForm();
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Record Expense
              </Button>
            )}
          </>
        }
      />

      {/* Accounting Separation Notice */}
      <div className="rounded-xl border border-[#69B6E6]/35 bg-[#EAF5FC]/70 px-4 py-3 text-xs text-[#243447]">
        <p className="font-semibold text-[#1B679D]">
          Accounting Integrity & Immutability Policy
        </p>
        <p className="mt-0.5 text-[#4A5568]">
          Operating expenses enter Profit & Loss directly. Raw fabric purchases (capitalized to
          Raw Material stock) and supplier/job-worker bill payments (liability settlements) are
          tracked separately so expenses are never double-counted. Posted vouchers cannot be silently
          overwritten — mistakes must use a{" "}
          <span className="font-medium text-[#243447]">
            Controlled Correction / Reversal Entry
          </span>
          .
        </p>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Active Operating Expenses"
          value={formatPaiseINR(data.summary.totalOperatingExpensesPaise)}
          subtitle={`${data.summary.activeCount} posted vouchers (${data.dateRange.label})`}
          icon={Wallet}
          tone="warning"
        />
        <StatCard
          title="Cash vs Digital Outflow"
          value={formatPaiseINR(data.summary.totalOutflowPaise)}
          subtitle={`Cash ${formatPaiseINR(data.summary.cashPaise)} • UPI/Bank ${formatPaiseINR(data.summary.digitalBankPaise)}`}
          icon={IndianRupee}
          tone="sky"
        />
        <StatCard
          title="Input GST on Expenses"
          value={formatPaiseINR(data.summary.totalGstPaise)}
          subtitle="Excluded from OPEX when entered separately"
          icon={FileText}
          tone="neutral"
        />
        <StatCard
          title="Corrections & Reversals"
          value={data.summary.cancelledCount}
          subtitle={`${data.summary.correctionCount} replacement vouchers active • Audit logged`}
          icon={History}
          tone={data.summary.cancelledCount > 0 ? "sky" : "success"}
        />
      </div>

      {/* Category Breakdown Cards */}
      <SectionCard
        title="Expense Breakdown by Category"
        description={`10 standardized operating expense heads for ${data.dateRange.label}`}
        icon={BarChart3}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {data.categoryBreakdown.map((cat) => (
            <button
              key={cat.category}
              type="button"
              onClick={() => {
                const next =
                  categoryFilter === cat.category ? "ALL" : cat.category;
                setCategoryFilter(next);
                void refreshExpenses({ category: next });
              }}
              className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                categoryFilter === cat.category
                  ? "border-[#2787C9] bg-[#EAF5FC]"
                  : "border-[#E4ECF2] bg-white hover:bg-[#F7FAFC]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#243447]">
                  {cat.label}
                </span>
                <span className="text-[11px] font-medium text-[#718096]">
                  {cat.sharePct}%
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold tabular-nums text-[#243447]">
                {formatPaiseINR(cat.amountPaise)}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E4ECF2]">
                <div
                  className="h-full rounded-full bg-[#2787C9]"
                  style={{ width: `${Math.min(100, cat.sharePct)}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-[#718096]">
                {cat.voucherCount}{" "}
                {cat.voucherCount === 1 ? "voucher" : "vouchers"}
              </p>
            </button>
          ))}
        </div>
      </SectionCard>

      {/* Filters & Register */}
      <SectionCard
        title="Expense Voucher Register"
        description="Searchable register showing active, corrected, and reversed vouchers"
        icon={FileText}
      >
        {/* Filter Bar */}
        <div className="mb-5 space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {ACCOUNTING_DATE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => handlePresetChange(p.value)}
                className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  preset === p.value
                    ? "border-[#2787C9] bg-[#2787C9] text-white"
                    : "border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#EAF5FC]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === "CUSTOM" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <Label htmlFor="exp-from" className="text-xs">
                  From Date
                </Label>
                <Input
                  id="exp-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="exp-to" className="text-xs">
                  To Date
                </Label>
                <Input
                  id="exp-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() =>
                    void refreshExpenses({
                      preset: "CUSTOM",
                      from: fromDate,
                      to: toDate,
                    })
                  }
                >
                  Apply Date Range
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#718096]" />
              <Input
                placeholder="Search voucher #, payee, description, ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void refreshExpenses();
                }}
                className="pl-9"
              />
            </div>

            <Select
              value={categoryFilter}
              onValueChange={(val) => {
                setCategoryFilter(val);
                void refreshExpenses({ category: val });
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {EXPENSE_CATEGORY_ITEMS.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={paymentModeFilter}
              onValueChange={(val) => {
                setPaymentModeFilter(val);
                void refreshExpenses({ paymentMode: val });
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All Payment Modes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Payment Modes</SelectItem>
                {EXPENSE_PAYMENT_MODE_ITEMS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-2">
              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  void refreshExpenses({ status: val });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Status</SelectItem>
                  <SelectItem value="POSTED">Posted Only</SelectItem>
                  <SelectItem value="CANCELLED">Reversed / Superseded</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void refreshExpenses()}
                disabled={loading}
              >
                {loading ? "..." : "Go"}
              </Button>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE] px-3.5 py-2.5 text-xs font-medium text-[#D9534F]">
            {errorMsg}
          </div>
        )}

        {data.expenses.length === 0 ? (
          <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] px-4 py-12 text-center">
            <Wallet className="mx-auto h-8 w-8 text-[#718096]" />
            <p className="mt-2 text-sm font-semibold text-[#243447]">
              No expense vouchers found
            </p>
            <p className="mt-1 text-xs text-[#718096]">
              Try changing the date preset or record a daily business expense.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {data.expenses.map((exp) => (
                <div
                  key={exp._id}
                  className="rounded-xl border border-[#E4ECF2] bg-white p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#1B679D]">
                          {exp.expenseNumber}
                        </span>
                        <StatusBadge status={exp.status} />
                        {exp.entryType === "CORRECTION" && (
                          <StatusBadge status="CORRECTION" />
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#243447]">
                        {exp.title}
                      </p>
                      <p className="text-xs text-[#718096]">
                        {exp.categoryLabel} • {formatDate(exp.expenseDate)} •{" "}
                        {exp.paymentMode}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(exp.amountPaise)}
                      </p>
                      {exp.gstAmountPaise > 0 && (
                        <p className="text-[11px] text-[#718096]">
                          +GST {formatPaiseINR(exp.gstAmountPaise)}
                        </p>
                      )}
                    </div>
                  </div>

                  {(exp.paidTo || exp.referenceNo || exp.description) && (
                    <p className="mt-2 text-xs text-[#4A5568]">
                      {[exp.paidTo && `Paid to ${exp.paidTo}`, exp.referenceNo && `Ref: ${exp.referenceNo}`, exp.description]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  )}

                  {exp.parentExpenseNumber && (
                    <p className="mt-1.5 rounded bg-[#FDF6E8] px-2 py-1 text-[11px] text-[#9A6816]">
                      Correction of {exp.parentExpenseNumber}:{" "}
                      {exp.correctionReason}
                    </p>
                  )}
                  {exp.cancelReason && (
                    <p className="mt-1.5 rounded bg-[#FDEEEE] px-2 py-1 text-[11px] text-[#B83B37]">
                      {exp.cancelReason}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4ECF2] pt-2.5">
                    <span className="text-[11px] text-[#718096]">
                      By {exp.createdByName}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {exp.attachmentUrl && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPreviewExpense(exp)}
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          Receipt
                        </Button>
                      )}
                      {canManageExpenses && exp.status === "POSTED" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openCorrectionDialog(exp)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Correct / Reverse
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-xs font-semibold uppercase tracking-wide text-[#718096]">
                    <th className="px-3 py-2.5">Voucher</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Category & Particulars</th>
                    <th className="px-3 py-2.5">Method / Ref</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF2]">
                  {data.expenses.map((exp) => (
                    <tr
                      key={exp._id}
                      className={
                        exp.status === "CANCELLED"
                          ? "bg-[#F7FAFC]/70 text-[#718096]"
                          : "hover:bg-[#F7FAFC]/60"
                      }
                    >
                      <td className="px-3 py-3 align-top">
                        <span className="font-mono text-xs font-bold text-[#1B679D]">
                          {exp.expenseNumber}
                        </span>
                        {exp.entryType === "CORRECTION" && (
                          <div className="mt-1">
                            <Badge variant="warning">
                              Corrects {exp.parentExpenseNumber}
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top text-xs text-[#243447]">
                        {formatDate(exp.expenseDate)}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{exp.categoryLabel}</Badge>
                          <span className="font-medium text-[#243447]">
                            {exp.title}
                          </span>
                        </div>
                        {(exp.paidTo || exp.description) && (
                          <p className="mt-1 text-xs text-[#718096]">
                            {[exp.paidTo && `Paid to: ${exp.paidTo}`, exp.description]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                        )}
                        {exp.correctionReason && (
                          <p className="mt-1 text-xs text-[#9A6816]">
                            Audit reason: {exp.correctionReason}
                          </p>
                        )}
                        {exp.cancelReason && (
                          <p className="mt-1 text-xs text-[#B83B37]">
                            {exp.cancelReason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top text-xs text-[#243447]">
                        <span className="font-medium">
                          {exp.paymentMode.replaceAll("_", " ")}
                        </span>
                        {exp.referenceNo && (
                          <p className="mt-0.5 font-mono text-[11px] text-[#718096]">
                            {exp.referenceNo}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right align-top">
                        <span
                          className={`font-bold tabular-nums ${
                            exp.status === "CANCELLED"
                              ? "line-through text-[#718096]"
                              : "text-[#243447]"
                          }`}
                        >
                          {formatPaiseINR(exp.amountPaise)}
                        </span>
                        {exp.gstAmountPaise > 0 && (
                          <p className="text-[11px] text-[#718096]">
                            +GST {formatPaiseINR(exp.gstAmountPaise)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <StatusBadge status={exp.status} />
                      </td>
                      <td className="px-3 py-3 text-right align-top">
                        <div className="flex justify-end gap-1.5">
                          {exp.attachmentUrl && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPreviewExpense(exp)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Receipt
                            </Button>
                          )}
                          {canManageExpenses && exp.status === "POSTED" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openCorrectionDialog(exp)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Correct
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SectionCard>

      {/* Immutable Audit Trail */}
      <SectionCard
        title="Expense Audit Log"
        description="Every expense creation, controlled correction, and reversal is permanently audited"
        icon={History}
      >
        {data.recentAuditLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#718096]">
            No expense audit events logged yet.
          </p>
        ) : (
          <div className="divide-y divide-[#E4ECF2]">
            {data.recentAuditLogs.map((log) => (
              <div
                key={log._id}
                className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        log.action === "EXPENSE_REVERSED"
                          ? "danger"
                          : log.action === "EXPENSE_CORRECTED"
                            ? "warning"
                            : "default"
                      }
                    >
                      {log.action.replaceAll("_", " ")}
                    </Badge>
                    <span className="text-xs font-medium text-[#243447]">
                      {log.summary}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#718096]">
                    By {log.actorName} (@{log.actorUsername})
                  </p>
                </div>
                <span className="shrink-0 text-[11px] text-[#718096]">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Record New Expense Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Operating Expense</DialogTitle>
            <DialogDescription>
              Post a daily business overhead voucher. Posted entries use
              controlled corrections for future changes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE] px-3 py-2 text-xs font-medium text-[#D9534F]">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="new-exp-cat">Expense Category *</Label>
                <Select
                  value={formCategory}
                  onValueChange={(v) =>
                    setFormCategory(v as CanonicalExpenseCategory)
                  }
                >
                  <SelectTrigger id="new-exp-cat" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORY_ITEMS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="new-exp-date">Expense Date *</Label>
                <Input
                  id="new-exp-date"
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="new-exp-amount">Amount (₹) *</Label>
                <Input
                  id="new-exp-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 2500"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="new-exp-gst">Input GST (₹, optional)</Label>
                <Input
                  id="new-exp-gst"
                  type="number"
                  step="0.01"
                  min="0"
                  value={formGstAmount}
                  onChange={(e) => setFormGstAmount(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="new-exp-mode">Payment Method *</Label>
                <Select
                  value={formPaymentMode}
                  onValueChange={(v) =>
                    setFormPaymentMode(v as ExpensePaymentModeValue)
                  }
                >
                  <SelectTrigger id="new-exp-mode" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_PAYMENT_MODE_ITEMS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="new-exp-ref">Reference / Bill No</Label>
                <Input
                  id="new-exp-ref"
                  placeholder="UTR / Cheque / Bill #"
                  value={formReferenceNo}
                  onChange={(e) => setFormReferenceNo(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="new-exp-title">Summary Title</Label>
                <Input
                  id="new-exp-title"
                  placeholder="e.g. Monthly Showroom Electricity"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="new-exp-paidto">Paid To</Label>
                <Input
                  id="new-exp-paidto"
                  placeholder="Vendor / Staff / Landlord"
                  value={formPaidTo}
                  onChange={(e) => setFormPaidTo(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="new-exp-desc">Description</Label>
              <Textarea
                id="new-exp-desc"
                rows={2}
                placeholder="Notes, dispatch details, or invoice remarks..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                className="mt-1"
              />
            </div>

            <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
              <Label htmlFor="new-exp-file" className="text-xs font-semibold">
                Attachment / Receipt (PNG, JPG, WEBP, PDF &lt; 400 KB)
              </Label>
              <Input
                id="new-exp-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleReceiptFileChange}
                className="mt-1.5 bg-white text-xs"
              />
              {formAttachmentName && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#229B70]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Attached: {formAttachmentName}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-[#EAF5FC] px-3 py-2 text-xs">
              <span className="font-medium text-[#1B679D]">
                Total Cash / Bank Outflow
              </span>
              <span className="text-sm font-bold tabular-nums text-[#243447]">
                ₹{formPreviewTotalRupees.toFixed(2)}
              </span>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post Expense Voucher"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Controlled Correction / Reversal Modal */}
      <Dialog
        open={Boolean(correctTarget)}
        onOpenChange={(open) => {
          if (!open) setCorrectTarget(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Controlled Correction — {correctTarget?.expenseNumber}
            </DialogTitle>
            <DialogDescription>
              Original voucher data stays preserved for audit compliance. Post a
              linked replacement correction entry or reverse the voucher.
            </DialogDescription>
          </DialogHeader>

          {correctTarget && (
            <form onSubmit={handleCorrectionSubmit} className="space-y-4">
              <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs">
                <p className="font-semibold text-[#243447]">
                  Original Voucher: {correctTarget.expenseNumber} (
                  {formatPaiseINR(correctTarget.amountPaise)})
                </p>
                <p className="mt-0.5 text-[#718096]">
                  {correctTarget.categoryLabel} •{" "}
                  {formatDate(correctTarget.expenseDate)} •{" "}
                  {correctTarget.paymentMode} • {correctTarget.title}
                </p>
              </div>

              {correctError && (
                <div className="rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE] px-3 py-2 text-xs font-medium text-[#D9534F]">
                  {correctError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectMode("CORRECT")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    correctMode === "CORRECT"
                      ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                      : "border-[#E4ECF2] bg-white text-[#718096]"
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Replace with Correction
                </button>
                <button
                  type="button"
                  onClick={() => setCorrectMode("REVERSE")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    correctMode === "REVERSE"
                      ? "border-[#D9534F] bg-[#FDEEEE] text-[#D9534F]"
                      : "border-[#E4ECF2] bg-white text-[#718096]"
                  }`}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reverse / Void Only
                </button>
              </div>

              <div>
                <Label htmlFor="corr-reason">
                  Mandatory Audit Reason * (min 5 chars)
                </Label>
                <Textarea
                  id="corr-reason"
                  required
                  rows={2}
                  placeholder="Explain why this entry is being corrected or reversed..."
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  className="mt-1"
                />
              </div>

              {correctMode === "CORRECT" && (
                <div className="space-y-3 rounded-xl border border-[#E4ECF2] p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="corr-cat">Corrected Category</Label>
                      <Select
                        value={correctCategory}
                        onValueChange={(v) =>
                          setCorrectCategory(v as CanonicalExpenseCategory)
                        }
                      >
                        <SelectTrigger id="corr-cat" className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EXPENSE_CATEGORY_ITEMS.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="corr-date">Corrected Date</Label>
                      <Input
                        id="corr-date"
                        type="date"
                        required
                        value={correctDate}
                        onChange={(e) => setCorrectDate(e.target.value)}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label htmlFor="corr-amount">Corrected Amount (₹)</Label>
                      <Input
                        id="corr-amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={correctAmount}
                        onChange={(e) => setCorrectAmount(e.target.value)}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label htmlFor="corr-gst">Corrected GST (₹)</Label>
                      <Input
                        id="corr-gst"
                        type="number"
                        step="0.01"
                        min="0"
                        value={correctGstAmount}
                        onChange={(e) => setCorrectGstAmount(e.target.value)}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label htmlFor="corr-mode">Payment Method</Label>
                      <Select
                        value={correctPaymentMode}
                        onValueChange={(v) =>
                          setCorrectPaymentMode(v as ExpensePaymentModeValue)
                        }
                      >
                        <SelectTrigger id="corr-mode" className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EXPENSE_PAYMENT_MODE_ITEMS.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="corr-ref">Reference No</Label>
                      <Input
                        id="corr-ref"
                        value={correctReferenceNo}
                        onChange={(e) => setCorrectReferenceNo(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="corr-title">Title</Label>
                      <Input
                        id="corr-title"
                        value={correctTitle}
                        onChange={(e) => setCorrectTitle(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label htmlFor="corr-paidto">Paid To</Label>
                      <Input
                        id="corr-paidto"
                        value={correctPaidTo}
                        onChange={(e) => setCorrectPaidTo(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="corr-desc">Description</Label>
                    <Textarea
                      id="corr-desc"
                      rows={2}
                      value={correctDescription}
                      onChange={(e) => setCorrectDescription(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCorrectTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={correctMode === "REVERSE" ? "destructive" : "default"}
                  disabled={correctSubmitting}
                >
                  <ShieldAlert className="h-4 w-4" />
                  {correctSubmitting
                    ? "Applying..."
                    : correctMode === "REVERSE"
                      ? "Reverse Voucher"
                      : "Post Correction Entry"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Receipt Preview Dialog */}
      <Dialog
        open={Boolean(previewExpense)}
        onOpenChange={(open) => {
          if (!open) setPreviewExpense(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Receipt — {previewExpense?.expenseNumber}
            </DialogTitle>
            <DialogDescription>
              {previewExpense?.attachmentName || previewExpense?.title}
            </DialogDescription>
          </DialogHeader>
          {previewExpense?.attachmentUrl && (
            <div className="overflow-hidden rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2">
              {previewExpense.attachmentUrl.startsWith("data:application/pdf") ? (
                <div className="py-8 text-center">
                  <p className="text-xs text-[#718096]">
                    PDF receipt attached ({previewExpense.attachmentName || "receipt.pdf"})
                  </p>
                  <Button asChild size="sm" className="mt-3">
                    <a
                      href={previewExpense.attachmentUrl}
                      download={previewExpense.attachmentName || "receipt.pdf"}
                    >
                      <Download className="h-4 w-4" />
                      Download PDF Receipt
                    </a>
                  </Button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewExpense.attachmentUrl}
                  alt={previewExpense.attachmentName || "Expense receipt"}
                  className="max-h-[60vh] w-full rounded object-contain"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
