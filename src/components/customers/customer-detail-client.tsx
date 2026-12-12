"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  IndianRupee,
  MapPin,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { RecordCustomerPaymentDialog } from "@/components/customers/record-customer-payment-dialog";
import { ReturnProductDialog } from "@/components/billing/return-product-dialog";
import { SendWhatsAppButton } from "@/components/whatsapp/send-whatsapp-button";
import { formatDate, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type { BillingShopHeaderDTO } from "@/services/billing.service";
import type { CustomerProfileDTO } from "@/services/customer.service";

interface CustomerDetailClientProps {
  userRole: UserRole;
  initialProfile: CustomerProfileDTO;
  initialTab?: string;
  shopSettings?: Pick<
    BillingShopHeaderDTO,
    | "companyName"
    | "upiId"
    | "upiName"
    | "bankName"
    | "bankAccountNo"
    | "bankIfsc"
    | "whatsappSettings"
  >;
}

function entryTypeBadgeVariant(entryType: string) {
  switch (entryType) {
    case "SALES_INVOICE":
    case "DEBIT_ADJUSTMENT":
      return "default" as const;
    case "PAYMENT_RECEIPT":
      return "success" as const;
    case "SALES_RETURN":
    case "CREDIT_NOTE":
      return "warning" as const;
    case "OPENING_BALANCE":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

export function CustomerDetailClient({
  userRole,
  initialProfile,
  initialTab = "ledger",
  shopSettings = {
    companyName: "Yashodhan Garments",
    upiId: "",
    upiName: "",
    bankName: "",
    bankAccountNo: "",
    bankIfsc: "",
  },
}: CustomerDetailClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "customers:manage");
  const canBill = hasPermission(userRole, "billing:create");
  const canCollect = hasPermission(userRole, "payments:record");

  const [profile, setProfile] = useState<CustomerProfileDTO>(initialProfile);
  const [activeTab, setActiveTab] = useState(
    ["purchases", "payments", "ledger", "returns"].includes(initialTab)
      ? initialTab
      : "ledger"
  );
  const [fromDate, setFromDate] = useState(
    initialProfile.statementSummary.fromDate ?? ""
  );
  const [toDate, setToDate] = useState(
    initialProfile.statementSummary.toDate ?? ""
  );
  const [entryTypeFilter, setEntryTypeFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [preselectInvoiceId, setPreselectInvoiceId] = useState<
    string | undefined
  >(undefined);
  const [returnInvoiceId, setReturnInvoiceId] = useState<string>("");
  const [returnInvoiceNumber, setReturnInvoiceNumber] = useState<string>("");

  const statementSectionRef = useRef<HTMLDivElement | null>(null);

  const {
    customer,
    summary,
    openInvoices,
    invoices,
    payments,
    returns,
    ledgerEntries,
    statementSummary,
  } = profile;

  async function reloadProfile(
    nextFrom = fromDate,
    nextTo = toDate,
    nextEntryType = entryTypeFilter
  ) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);
      if (nextEntryType && nextEntryType !== "ALL") {
        qs.set("entryType", nextEntryType);
      }

      const res = await fetch(
        `/api/customers/${customer._id}?${qs.toString()}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Refresh failed",
          description: data.error || "Unable to load customer profile.",
          variant: "error",
        });
        return;
      }
      setProfile(data as CustomerProfileDTO);
    } finally {
      setLoading(false);
    }
  }

  async function handleRecalculateLedger() {
    setRecalculating(true);
    try {
      const res = await fetch(`/api/customers/${customer._id}/recalculate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Recalculation failed",
          description: data.error || "Unable to recalculate customer ledger.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Ledger recalculated",
        description: `Closing balance verified at ${formatPaiseINR(data.customer.outstandingBalancePaise)}`,
        variant: "success",
      });
      await reloadProfile();
    } finally {
      setRecalculating(false);
    }
  }

  function openPaymentDialog(invoiceId?: string) {
    setPreselectInvoiceId(invoiceId);
    setPayOpen(true);
  }

  function handleViewStatement() {
    setActiveTab("ledger");
    setTimeout(() => {
      statementSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  }

  const exportQs = new URLSearchParams();
  if (fromDate) exportQs.set("from", fromDate);
  if (toDate) exportQs.set("to", toDate);
  if (entryTypeFilter !== "ALL") exportQs.set("entryType", entryTypeFilter);
  const queryStr = exportQs.toString();
  const exportHref = `/api/customers/${customer._id}/statement/export${queryStr ? `?${queryStr}` : ""}`;
  const printHref = `/customers/${customer._id}/statement${queryStr ? `?${queryStr}&print=1` : "?print=1"}`;

  const locationLabel = [
    customer.village,
    customer.city,
    customer.district,
    customer.state,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <Link
          href="/customers"
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#1B679D] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customer Directory
        </Link>
      </div>

      {/* Customer Profile Header + Quick Actions */}
      <div className="rounded-xl border border-[#E4ECF2] bg-white p-4 shadow-[0_1px_2px_rgba(36,52,71,0.04)] sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {customer.customerCode}
              </Badge>
              <h1 className="text-xl font-bold tracking-tight text-[#243447] sm:text-2xl">
                {customer.shopName}
              </h1>
              <StatusBadge
                status={customer.isActive ? "ACTIVE" : "INACTIVE"}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#243447]">
              {customer.ownerName && (
                <span>
                  Owner: <strong>{customer.ownerName}</strong>
                </span>
              )}
              {customer.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#1B679D] hover:underline"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {customer.phone}
                </a>
              )}
              {locationLabel && (
                <span className="inline-flex items-center gap-1 text-[#718096]">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  {locationLabel}
                </span>
              )}
              {customer.gstin && (
                <span className="font-mono text-[#718096]">
                  GSTIN: <strong className="text-[#243447]">{customer.gstin}</strong>
                </span>
              )}
            </div>

            {(customer.address || customer.notes) && (
              <div className="space-y-1 text-xs text-[#718096]">
                {customer.address && <p>Address: {customer.address}</p>}
                {customer.notes && <p>Notes: {customer.notes}</p>}
              </div>
            )}
          </div>

          {/* Primary Actions — Mobile-first button grid for iPhone quick operations */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {canBill && (
              <Button asChild size="sm">
                <Link href={`/billing?customerId=${customer._id}`}>
                  <FilePlus2 className="h-4 w-4" />
                  Create Invoice
                </Link>
              </Button>
            )}
            {canCollect && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => openPaymentDialog()}
              >
                <CreditCard className="h-4 w-4" />
                Record Payment
              </Button>
            )}
            <SendWhatsAppButton
              mode="reminder"
              customerId={customer._id}
              customerName={customer.shopName}
              customerPhone={customer.phone}
              totalOutstandingPaise={summary.outstandingBalancePaise}
              unpaidInvoices={invoices
                .filter(
                  (inv) => inv.status === "ISSUED" && inv.balanceDuePaise > 0
                )
                .map((inv) => ({
                  invoiceNumber: inv.invoiceNumber,
                  balanceDuePaise: inv.balanceDuePaise,
                  dueDate: inv.dueDate,
                }))}
              shopSettings={shopSettings}
              source="CUSTOMER_DETAIL"
            />
            {canBill && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setReturnInvoiceId("");
                  setReturnInvoiceNumber("");
                  setReturnOpen(true);
                }}
              >
                <RotateCcw className="h-4 w-4" />
                Return Product
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleViewStatement}
            >
              <BookOpen className="h-4 w-4" />
              View Statement
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={printHref} target="_blank" rel="noopener noreferrer">
                <Printer className="h-4 w-4" />
                Print Statement
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={exportHref} download>
                <Download className="h-4 w-4" />
                Export Statement
              </a>
            </Button>
            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditOpen(true)}
              >
                <Edit3 className="h-4 w-4" />
                Edit Shop
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Customer Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard
          title="Total Purchases"
          value={formatPaiseINR(summary.totalPurchasesPaise)}
          subtitle={`${summary.totalShirtsPurchased.toLocaleString("en-IN")} total shirts`}
          icon={ShoppingBag}
          tone="sky"
        />
        <StatCard
          title="Total Amount Paid"
          value={formatPaiseINR(summary.totalPaidPaise)}
          subtitle={`${summary.totalReceiptsCount} payment receipt(s)`}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title="Outstanding Balance"
          value={formatPaiseINR(summary.outstandingBalancePaise)}
          subtitle={`Opening: ${formatPaiseINR(summary.openingBalancePaise)}`}
          icon={Wallet}
          tone={
            summary.outstandingBalancePaise > 0
              ? "warning"
              : summary.outstandingBalancePaise < 0
                ? "sky"
                : "success"
          }
        />
        <StatCard
          title="Total Invoices"
          value={summary.totalInvoices}
          subtitle={`${summary.pendingInvoicesCount} pending settlement`}
          icon={IndianRupee}
          tone="sky"
        />
        <StatCard
          title="Last Purchase Date"
          value={
            summary.lastPurchaseDate
              ? formatDate(summary.lastPurchaseDate)
              : "No bills yet"
          }
          subtitle={
            summary.totalReturnedPaise > 0
              ? `Returns: ${formatPaiseINR(summary.totalReturnedPaise)}`
              : `Credit terms: ${customer.paymentTermsDays} days`
          }
          icon={CalendarClock}
          tone="neutral"
        />
      </div>

      {/* Tabs: Ledger / Purchase History / Payment History / Returns */}
      <div ref={statementSectionRef} className="min-w-0">
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="min-w-0 space-y-4"
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-[#E4ECF2] bg-white p-1 sm:inline-flex sm:w-auto sm:flex-wrap">
            <TabsTrigger
              value="ledger"
              className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate">Customer Ledger</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {ledgerEntries.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="purchases"
              className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate">Purchase History</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {invoices.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="payments"
              className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <Receipt className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate">Payment History</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {payments.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="returns"
              className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate">Returns / Notes</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {returns.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: CUSTOMER LEDGER / RUNNING ACCOUNT STATEMENT */}
          <TabsContent value="ledger" className="space-y-4">
            {/* Period & Entry Type Filter Bar */}
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                <div className="lg:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-[#718096]">
                    From Date
                  </label>
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    aria-label="Statement from date"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-[#718096]">
                    To Date
                  </label>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    aria-label="Statement to date"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-[#718096]">
                    Transaction Type
                  </label>
                  <NativeSelect
                    value={entryTypeFilter}
                    onChange={(e) => setEntryTypeFilter(e.target.value)}
                    aria-label="Filter ledger by transaction type"
                  >
                    <option value="ALL">All Transactions</option>
                    <option value="OPENING_BALANCE">Opening Balance</option>
                    <option value="SALES_INVOICE">Sales Invoices (Debit)</option>
                    <option value="PAYMENT_RECEIPT">
                      Payments Received (Credit)
                    </option>
                    <option value="SALES_RETURN">
                      Sales Returns / Credit Notes
                    </option>
                  </NativeSelect>
                </div>
                <div className="flex flex-wrap items-end gap-2 lg:col-span-3">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      void reloadProfile(fromDate, toDate, entryTypeFilter)
                    }
                    disabled={loading}
                    className="flex-1"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    />
                    Apply
                  </Button>
                  {canManage && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRecalculateLedger()}
                      disabled={recalculating}
                      title="Recalculate running balances from server ledger"
                    >
                      {recalculating ? "Syncing..." : "Recalculate"}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Statement Totals Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
                <p className="text-[11px] text-[#718096]">
                  Period Opening Balance
                </p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-[#243447]">
                  {formatPaiseINR(statementSummary.openingBalancePaise)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
                <p className="text-[11px] text-[#718096]">
                  Total Debit (Bills + Opening)
                </p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-[#243447]">
                  {formatPaiseINR(statementSummary.totalDebitPaise)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
                <p className="text-[11px] text-[#718096]">
                  Total Credit (Paid / Returns)
                </p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-[#229B70]">
                  -{formatPaiseINR(statementSummary.totalCreditPaise)}
                </p>
              </div>
              <div className="rounded-xl border border-[#D6E6F2] bg-[#EAF5FC]/70 p-3">
                <p className="text-[11px] font-medium text-[#1B679D]">
                  Closing Balance
                </p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-[#1B679D]">
                  {formatPaiseINR(statementSummary.closingBalancePaise)}
                </p>
              </div>
            </div>

            <SectionCard
              title="Running Account Statement"
              description="Invoices increase balance (Debit); Payments & Sales Returns reduce balance (Credit). Calculated on server."
              icon={FileSpreadsheet}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={printHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={exportHref} download>
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </a>
                  </Button>
                </div>
              }
            >
              {ledgerEntries.length === 0 ? (
                <EmptyState
                  icon={<BookOpen className="h-6 w-6" />}
                  title="No ledger entries yet"
                  description="Opening balances, wholesale invoices, payments received, and credit notes will appear here chronologically."
                />
              ) : (
                <>
                  {/* Mobile Ledger Cards (< md) */}
                  <div className="space-y-2.5 md:hidden">
                    {ledgerEntries.map((row) => (
                      <div
                        key={row._id}
                        className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-semibold text-[#1B679D]">
                              {row.referenceNumber}
                            </p>
                            <p className="mt-0.5 font-medium text-[#243447]">
                              {row.particulars}
                            </p>
                          </div>
                          <Badge variant={entryTypeBadgeVariant(row.entryType)}>
                            {row.entryType.replaceAll("_", " ")}
                          </Badge>
                        </div>

                        <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#E4ECF2] pt-2">
                          <div>
                            <p className="text-[11px] text-[#718096]">Debit</p>
                            <p className="font-semibold tabular-nums text-[#243447]">
                              {row.debitPaise > 0
                                ? formatPaiseINR(row.debitPaise)
                                : "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#718096]">Credit</p>
                            <p className="font-semibold tabular-nums text-[#229B70]">
                              {row.creditPaise > 0
                                ? formatPaiseINR(row.creditPaise)
                                : "—"}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-[#718096]">
                              Balance
                            </p>
                            <p className="font-bold tabular-nums text-[#1B679D]">
                              {formatPaiseINR(row.runningBalancePaise)}
                            </p>
                          </div>
                        </div>

                        <p className="mt-1.5 text-[11px] text-[#718096]">
                          {formatDate(row.entryDate)}
                          {row.paymentMode
                            ? ` • ${row.paymentMode.replaceAll("_", " ")}`
                            : ""}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Ledger Table (>= md) */}
                  <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                        <tr>
                          <th className="px-3 py-2.5 font-medium">Date</th>
                          <th className="px-3 py-2.5 font-medium">
                            Particulars
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Debit (+)
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Credit (-)
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Running Balance
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4ECF2]">
                        {ledgerEntries.map((row) => (
                          <tr key={row._id} className="hover:bg-[#F7FAFC]/60">
                            <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                              {formatDate(row.entryDate)}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-semibold text-[#1B679D]">
                                  {row.referenceNumber}
                                </span>
                                <Badge
                                  variant={entryTypeBadgeVariant(row.entryType)}
                                  className="text-[10px]"
                                >
                                  {row.entryType.replaceAll("_", " ")}
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-[#243447]">
                                {row.particulars}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[#243447]">
                              {row.debitPaise > 0
                                ? formatPaiseINR(row.debitPaise)
                                : "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[#229B70]">
                              {row.creditPaise > 0
                                ? formatPaiseINR(row.creditPaise)
                                : "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[#1B679D]">
                              {formatPaiseINR(row.runningBalancePaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </SectionCard>
          </TabsContent>

          {/* TAB 2: PURCHASE HISTORY */}
          <TabsContent value="purchases">
            <SectionCard
              title="Wholesale Purchase History"
              description="Every invoice raised for this retail shop with product bundles, shirt quantities, and settlement status."
              icon={ShoppingBag}
            >
              {invoices.length === 0 ? (
                <EmptyState
                  icon={<ShoppingBag className="h-6 w-6" />}
                  title="No invoices billed yet"
                  description="Wholesale invoices created for this retailer will appear here with set breakdown and pending dues."
                  action={
                    canBill ? (
                      <Button asChild size="sm">
                        <Link href={`/billing?customerId=${customer._id}`}>
                          <FilePlus2 className="h-4 w-4" />
                          Create First Invoice
                        </Link>
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  {/* Mobile Purchase Cards (< md) */}
                  <div className="space-y-3 md:hidden">
                    {invoices.map((inv) => (
                      <div
                        key={inv._id}
                        className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={`/billing/${inv._id}`}
                              className="font-mono text-sm font-bold text-[#1B679D] hover:underline"
                            >
                              {inv.invoiceNumber}
                            </Link>
                            <p className="text-[11px] text-[#718096]">
                              {formatDate(inv.invoiceDate)} •{" "}
                              {inv.paymentMode.replaceAll("_", " ")}
                            </p>
                          </div>
                          <StatusBadge
                            status={
                              inv.status === "CANCELLED"
                                ? "CANCELLED"
                                : inv.paymentStatus
                            }
                          />
                        </div>

                        <p className="mt-2 text-[#243447]">
                          {inv.productsLabel}
                        </p>

                        <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg border border-[#E4ECF2] bg-white p-2.5">
                          <div>
                            <p className="text-[11px] text-[#718096]">
                              Sets / Shirts
                            </p>
                            <p className="font-semibold tabular-nums text-[#243447]">
                              {inv.totalSetCount} sets • {inv.totalPieces} pcs
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-[#718096]">
                              Bill Total
                            </p>
                            <p className="font-bold tabular-nums text-[#243447]">
                              {formatPaiseINR(inv.grandTotalPaise)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#718096]">Paid</p>
                            <p className="font-semibold tabular-nums text-[#229B70]">
                              {formatPaiseINR(inv.paidAmountPaise)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-[#718096]">
                              Pending
                            </p>
                            <p
                              className={`font-bold tabular-nums ${
                                inv.balanceDuePaise > 0
                                  ? "text-[#D99B32]"
                                  : "text-[#229B70]"
                              }`}
                            >
                              {formatPaiseINR(inv.balanceDuePaise)}
                            </p>
                          </div>
                        </div>

                        {inv.status === "ISSUED" && (canCollect || canBill) && (
                          <div className="mt-2.5 grid grid-cols-2 gap-2">
                            {canCollect && inv.balanceDuePaise > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openPaymentDialog(inv._id)}
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Receive Payment
                              </Button>
                            )}
                            {canBill && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className={
                                  canCollect && inv.balanceDuePaise > 0
                                    ? ""
                                    : "col-span-2"
                                }
                                onClick={() => {
                                  setReturnInvoiceId(inv._id);
                                  setReturnInvoiceNumber(inv.invoiceNumber);
                                  setReturnOpen(true);
                                }}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Return Product
                              </Button>
                            )}
                            <div className="col-span-2">
                              <SendWhatsAppButton
                                mode="invoice"
                                customerId={customer._id}
                                customerName={customer.shopName}
                                customerPhone={customer.phone}
                                shopSettings={shopSettings}
                                source="CUSTOMER_PURCHASES"
                                invoice={{
                                  _id: inv._id,
                                  invoiceNumber: inv.invoiceNumber,
                                  invoiceDate: inv.invoiceDate,
                                  grandTotalPaise: inv.grandTotalPaise,
                                  balanceDuePaise: inv.balanceDuePaise,
                                  status: inv.status,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop Purchase Table (>= md) */}
                  <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                        <tr>
                          <th className="px-3 py-2.5 font-medium">Invoice #</th>
                          <th className="px-3 py-2.5 font-medium">Date</th>
                          <th className="px-3 py-2.5 font-medium">
                            Products &amp; Sets
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Set Qty
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Total Shirts
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Bill Total
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Paid
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Pending
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4ECF2]">
                        {invoices.map((inv) => (
                          <tr key={inv._id} className="hover:bg-[#F7FAFC]/60">
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <Link
                                href={`/billing/${inv._id}`}
                                className="font-mono font-semibold text-[#1B679D] hover:underline"
                              >
                                {inv.invoiceNumber}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                              {formatDate(inv.invoiceDate)}
                            </td>
                            <td className="max-w-xs px-3 py-2.5 text-[#243447]">
                              {inv.productsLabel}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[#243447]">
                              {inv.totalSetCount > 0
                                ? `${inv.totalSetCount} sets`
                                : "Loose"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[#243447]">
                              {inv.totalPieces} pcs
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[#243447]">
                              {formatPaiseINR(inv.grandTotalPaise)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[#229B70]">
                              {formatPaiseINR(inv.paidAmountPaise)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right">
                              <span
                                className={`font-bold tabular-nums ${
                                  inv.balanceDuePaise > 0
                                    ? "text-[#D99B32]"
                                    : "text-[#229B70]"
                                }`}
                              >
                                {formatPaiseINR(inv.balanceDuePaise)}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right">
                              <div className="inline-flex items-start justify-end gap-1.5">
                                {inv.status === "ISSUED" && (
                                  <SendWhatsAppButton
                                    mode="invoice"
                                    customerId={customer._id}
                                    customerName={customer.shopName}
                                    customerPhone={customer.phone}
                                    shopSettings={shopSettings}
                                    source="CUSTOMER_PURCHASES"
                                    label="WhatsApp"
                                    showDisabledReason={false}
                                    className="h-7 border-[#BFE6D6] bg-[#ECF8F3] px-2 text-xs text-[#166E4F] hover:bg-[#DCF2E9]"
                                    invoice={{
                                      _id: inv._id,
                                      invoiceNumber: inv.invoiceNumber,
                                      invoiceDate: inv.invoiceDate,
                                      grandTotalPaise: inv.grandTotalPaise,
                                      balanceDuePaise: inv.balanceDuePaise,
                                      status: inv.status,
                                    }}
                                  />
                                )}
                                {canCollect &&
                                  inv.status === "ISSUED" &&
                                  inv.balanceDuePaise > 0 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2.5 text-xs"
                                      onClick={() => openPaymentDialog(inv._id)}
                                    >
                                      Pay
                                    </Button>
                                  )}
                                {canBill && inv.status === "ISSUED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-xs"
                                    onClick={() => {
                                      setReturnInvoiceId(inv._id);
                                      setReturnInvoiceNumber(inv.invoiceNumber);
                                      setReturnOpen(true);
                                    }}
                                  >
                                    Return
                                  </Button>
                                )}
                                {!(
                                  (canCollect &&
                                    inv.status === "ISSUED" &&
                                    inv.balanceDuePaise > 0) ||
                                  (canBill && inv.status === "ISSUED")
                                ) && (
                                  <StatusBadge
                                    status={
                                      inv.status === "CANCELLED"
                                        ? "CANCELLED"
                                        : inv.paymentStatus
                                    }
                                  />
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
          </TabsContent>

          {/* TAB 3: PAYMENT HISTORY */}
          <TabsContent value="payments">
            <SectionCard
              title="Payment Receipts History"
              description="Cash, UPI, Bank Transfer, and Cheque payments received from this retailer."
              icon={Receipt}
              action={
                canCollect ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openPaymentDialog()}
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Record Payment
                  </Button>
                ) : undefined
              }
            >
              {payments.length === 0 ? (
                <EmptyState
                  icon={<Receipt className="h-6 w-6" />}
                  title="No payment receipts recorded"
                  description="Record Cash, UPI, Bank Transfer, or Cheque collections against pending bills or on-account balance."
                />
              ) : (
                <>
                  {/* Mobile Payment Cards (< md) */}
                  <div className="space-y-2.5 md:hidden">
                    {payments.map((rcp) => (
                      <div
                        key={rcp._id}
                        className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-[#1B679D]">
                              {rcp.receiptNumber}
                            </p>
                            <p className="text-[11px] text-[#718096]">
                              {formatDate(rcp.receiptDate)} •{" "}
                              {rcp.paymentMode.replaceAll("_", " ")}
                            </p>
                          </div>
                          <span className="text-sm font-bold tabular-nums text-[#229B70]">
                            {formatPaiseINR(rcp.amountPaise)}
                          </span>
                        </div>
                        {rcp.referenceNo && (
                          <p className="mt-1.5 font-mono text-[11px] text-[#243447]">
                            Ref: {rcp.referenceNo}
                          </p>
                        )}
                        {rcp.allocations.length > 0 && (
                          <p className="mt-1 text-[11px] text-[#718096]">
                            Settled:{" "}
                            {rcp.allocations
                              .map((a) => a.invoiceNumber)
                              .join(", ")}
                          </p>
                        )}
                        {rcp.notes && (
                          <p className="mt-1 text-[11px] text-[#718096]">
                            {rcp.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop Payment Table (>= md) */}
                  <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                        <tr>
                          <th className="px-3 py-2.5 font-medium">Receipt #</th>
                          <th className="px-3 py-2.5 font-medium">Date</th>
                          <th className="px-3 py-2.5 font-medium">
                            Payment Mode
                          </th>
                          <th className="px-3 py-2.5 font-medium">
                            Reference #
                          </th>
                          <th className="px-3 py-2.5 font-medium">
                            Invoice Allocation / Remarks
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Amount Received
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4ECF2]">
                        {payments.map((rcp) => (
                          <tr key={rcp._id} className="hover:bg-[#F7FAFC]/60">
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#1B679D]">
                              {rcp.receiptNumber}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                              {formatDate(rcp.receiptDate)}
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge variant="outline">
                                {rcp.paymentMode.replaceAll("_", " ")}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[#243447]">
                              {rcp.referenceNo || "—"}
                            </td>
                            <td className="px-3 py-2.5 text-[#718096]">
                              {rcp.allocations.length > 0 && (
                                <p className="font-medium text-[#243447]">
                                  {rcp.allocations
                                    .map(
                                      (a) =>
                                        `${a.invoiceNumber} (${formatPaiseINR(a.allocatedPaise)})`
                                    )
                                    .join(", ")}
                                </p>
                              )}
                              {rcp.notes && <p>{rcp.notes}</p>}
                              {rcp.allocations.length === 0 && !rcp.notes && (
                                <span>On-account receipt</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[#229B70]">
                              {formatPaiseINR(rcp.amountPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </SectionCard>
          </TabsContent>

          {/* TAB 4: SALES RETURNS / CREDIT NOTES */}
          <TabsContent value="returns">
            <SectionCard
              title="Sales Returns & Credit Notes"
              description="Returned shirts and credit notes that automatically reduce this retailer's outstanding balance."
              icon={RotateCcw}
              action={
                canBill ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setReturnInvoiceId("");
                      setReturnInvoiceNumber("");
                      setReturnOpen(true);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Return Product
                  </Button>
                ) : undefined
              }
            >
              {returns.length === 0 ? (
                <EmptyState
                  icon={<RotateCcw className="h-6 w-6" />}
                  title="No sales returns recorded"
                  description="Sales returns and credit notes posted against invoices for this customer will appear here."
                  action={
                    canBill ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setReturnInvoiceId("");
                          setReturnInvoiceNumber("");
                          setReturnOpen(true);
                        }}
                      >
                        <RotateCcw className="h-4 w-4" />
                        Return Product
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {returns.map((ret) => (
                    <div
                      key={ret._id}
                      className="flex flex-col gap-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#1B679D]">
                            {ret.returnNumber}
                          </span>
                          {ret.originalInvoiceNumber && (
                            <Badge variant="outline">
                              Against {ret.originalInvoiceNumber}
                            </Badge>
                          )}
                          <StatusBadge status={ret.status} />
                        </div>
                        <p className="mt-1 text-[#243447]">{ret.reason}</p>
                        <p className="mt-0.5 text-[11px] text-[#718096]">
                          {formatDate(ret.returnDate)} •{" "}
                          {ret.totalReturnedPieces} pcs returned •{" "}
                          {ret.refundMode.replaceAll("_", " ")}
                        </p>
                      </div>
                      <div className="text-right font-bold tabular-nums text-[#229B70]">
                        -{formatPaiseINR(ret.totalReturnPaise)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </TabsContent>
        </Tabs>
      </div>

      <CustomerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        editingCustomer={customer}
        onSaved={() => void reloadProfile()}
      />

      <RecordCustomerPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        customer={{
          _id: customer._id,
          shopName: customer.shopName,
          outstandingBalancePaise: customer.outstandingBalancePaise,
        }}
        openInvoices={openInvoices}
        preselectedInvoiceId={preselectInvoiceId}
        onRecorded={() => void reloadProfile()}
      />

      <ReturnProductDialog
        open={returnOpen}
        onOpenChange={setReturnOpen}
        initialCustomerId={customer._id}
        initialCustomerName={customer.shopName}
        initialSalesInvoiceId={returnInvoiceId}
        initialInvoiceNumber={returnInvoiceNumber}
        lockCustomer
        customerInvoices={invoices.map((i) => ({
          _id: i._id,
          invoiceNumber: i.invoiceNumber,
          invoiceDate: i.invoiceDate,
          status: i.status,
          grandTotalPaise: i.grandTotalPaise,
        }))}
        onRecorded={() => void reloadProfile()}
      />
    </div>
  );
}
