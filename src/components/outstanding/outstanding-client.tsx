"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Eye,
  IndianRupee,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { SendWhatsAppButton } from "@/components/whatsapp/send-whatsapp-button";
import { formatDate, formatPaiseINR } from "@/lib/format";
import type { BillingShopHeaderDTO } from "@/services/billing.service";
import type {
  OutstandingCustomerRowDTO,
  OutstandingSummaryDTO,
} from "@/services/outstanding.service";

interface OutstandingClientProps {
  accounts: OutstandingCustomerRowDTO[];
  summary: OutstandingSummaryDTO;
  shopSettings: BillingShopHeaderDTO;
}

export function OutstandingClient({
  accounts,
  summary,
  shopSettings,
}: OutstandingClientProps) {
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState("ALL");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((row) => {
      if (filterMode === "OVERDUE" && row.maxDaysOverdue <= 0) return false;
      if (filterMode === "VALID_PHONE" && !row.normalizedPhoneE164) return false;
      if (filterMode === "MISSING_PHONE" && row.normalizedPhoneE164) return false;
      if (!q) return true;
      const hay = [
        row.shopName,
        row.ownerName,
        row.customerCode,
        row.phone,
        row.village,
        row.city,
        ...row.unpaidInvoices.map((i) => i.invoiceNumber),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [accounts, search, filterMode]);

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Outstanding Accounts & Dues"
        description="Read-only receivable summary of wholesale buyers with unpaid balances and quick WhatsApp reminders."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Total Receivable"
          value={formatPaiseINR(summary.totalOutstandingPaise)}
          subtitle={`${summary.unpaidInvoicesCount} unpaid invoice(s)`}
          icon={IndianRupee}
          tone="warning"
        />
        <StatCard
          title="Customers with Dues"
          value={summary.customersCount}
          subtitle="Active buyers with balance > ₹0"
          icon={Users}
          tone="sky"
        />
        <StatCard
          title="Overdue Accounts"
          value={summary.overdueCustomersCount}
          subtitle="Past invoice due date"
          icon={AlertTriangle}
          tone={summary.overdueCustomersCount > 0 ? "danger" : "success"}
        />
        <StatCard
          title="WhatsApp Ready"
          value={`${summary.validWhatsAppCount} / ${summary.customersCount}`}
          subtitle="Valid +91 mobile numbers"
          icon={MessageCircle}
          tone="success"
        />
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search retail shop, village, mobile, or invoice number..."
              className="pl-9"
            />
          </div>
          <div className="sm:col-span-4">
            <NativeSelect
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value)}
              aria-label="Filter outstanding accounts"
            >
              <option value="ALL">All Outstanding ({accounts.length})</option>
              <option value="OVERDUE">
                Overdue Past Due ({summary.overdueCustomersCount})
              </option>
              <option value="VALID_PHONE">
                Valid WhatsApp Mobile ({summary.validWhatsAppCount})
              </option>
              <option value="MISSING_PHONE">
                Missing / Invalid Mobile (
                {accounts.length - summary.validWhatsAppCount})
              </option>
            </NativeSelect>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-6 w-6" />}
          title={
            accounts.length === 0
              ? "No outstanding dues"
              : "No matching outstanding accounts"
          }
          description={
            accounts.length === 0
              ? "All active retail customers are currently settled."
              : "Clear or adjust your search filter to see pending accounts."
          }
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((row) => (
              <div
                key={row.customerId}
                className="rounded-xl border border-[#E4ECF2] bg-white p-4 shadow-[0_1px_2px_rgba(36,52,71,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/customers/${row.customerId}`}
                      className="text-sm font-bold text-[#1B679D] hover:underline"
                    >
                      {row.shopName}
                    </Link>
                    <p className="font-mono text-[11px] text-[#718096]">
                      {row.customerCode}
                      {row.ownerName ? ` • ${row.ownerName}` : ""}
                    </p>
                  </div>
                  {row.maxDaysOverdue > 0 ? (
                    <Badge variant="danger" className="text-[11px]">
                      {row.maxDaysOverdue}d overdue
                    </Badge>
                  ) : (
                    <Badge variant="warning" className="text-[11px]">
                      Pending
                    </Badge>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap gap-3 text-xs text-[#556477]">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="h-3.5 w-3.5" />
                    {row.normalizedPhoneE164 || row.phone || "No mobile"}
                  </span>
                  {(row.village || row.city) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {[row.village, row.city].filter(Boolean).join(", ")}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-2">
                  <span className="text-xs text-[#718096]">
                    Total Outstanding
                  </span>
                  <span className="text-sm font-bold tabular-nums text-[#D99B32]">
                    {formatPaiseINR(row.outstandingBalancePaise)}
                  </span>
                </div>

                {row.unpaidInvoices.length > 0 && (
                  <div className="mt-2.5 space-y-1 rounded-lg border border-[#E4ECF2] p-2.5 text-xs">
                    <p className="text-[11px] font-semibold text-[#556477]">
                      Unpaid Bills ({row.unpaidInvoices.length})
                    </p>
                    {row.unpaidInvoices.map((inv) => (
                      <div
                        key={inv._id}
                        className="flex items-center justify-between gap-2"
                      >
                        <Link
                          href={`/billing/${inv._id}`}
                          className="font-mono text-[#1B679D] hover:underline"
                        >
                          {inv.invoiceNumber}
                        </Link>
                        <span className="tabular-nums text-[#243447]">
                          {formatPaiseINR(inv.balanceDuePaise)}
                          {inv.daysOverdue > 0
                            ? ` (${inv.daysOverdue}d)`
                            : inv.dueDate
                              ? ` • Due ${formatDate(inv.dueDate)}`
                              : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <SendWhatsAppButton
                    mode="reminder"
                    customerId={row.customerId}
                    customerName={row.shopName}
                    customerPhone={row.phone}
                    totalOutstandingPaise={row.outstandingBalancePaise}
                    unpaidInvoices={row.unpaidInvoices}
                    shopSettings={shopSettings}
                    source="OUTSTANDING"
                  />
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/customers/${row.customerId}`}>
                      <Eye className="h-3.5 w-3.5" />
                      Account
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#E4ECF2] bg-white shadow-[0_1px_2px_rgba(36,52,71,0.04)] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                <tr>
                  <th className="px-4 py-3 font-medium">Retail Shop</th>
                  <th className="px-3 py-3 font-medium">Mobile</th>
                  <th className="px-3 py-3 font-medium">Location</th>
                  <th className="px-3 py-3 font-medium">Unpaid Bills</th>
                  <th className="px-3 py-3 text-right font-medium">
                    Total Outstanding
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4ECF2]">
                {filtered.map((row) => (
                  <tr key={row.customerId} className="hover:bg-[#F7FAFC]/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/customers/${row.customerId}`}
                        className="font-semibold text-[#1B679D] hover:underline"
                      >
                        {row.shopName}
                      </Link>
                      <p className="font-mono text-[11px] text-[#718096]">
                        {row.customerCode}
                        {row.ownerName ? ` • ${row.ownerName}` : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-[#243447]">
                      {row.normalizedPhoneE164 || row.phone || "—"}
                    </td>
                    <td className="px-3 py-3 text-[#243447]">
                      {[row.village, row.city].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-3">
                      {row.unpaidInvoices.length === 0 ? (
                        <span className="text-[#718096]">
                          Opening balance / ledger due
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          {row.unpaidInvoices.slice(0, 3).map((inv) => (
                            <div
                              key={inv._id}
                              className="flex items-center gap-2"
                            >
                              <Link
                                href={`/billing/${inv._id}`}
                                className="font-mono text-[#1B679D] hover:underline"
                              >
                                {inv.invoiceNumber}
                              </Link>
                              <span className="tabular-nums text-[#243447]">
                                {formatPaiseINR(inv.balanceDuePaise)}
                              </span>
                              {inv.daysOverdue > 0 && (
                                <span className="text-[11px] font-medium text-[#A93532]">
                                  ({inv.daysOverdue}d overdue)
                                </span>
                              )}
                            </div>
                          ))}
                          {row.unpaidInvoices.length > 3 && (
                            <span className="text-[11px] text-[#718096]">
                              +{row.unpaidInvoices.length - 3} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[#D99B32]">
                      {formatPaiseINR(row.outstandingBalancePaise)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-start justify-end gap-2">
                        <SendWhatsAppButton
                          mode="reminder"
                          customerId={row.customerId}
                          customerName={row.shopName}
                          customerPhone={row.phone}
                          totalOutstandingPaise={row.outstandingBalancePaise}
                          unpaidInvoices={row.unpaidInvoices}
                          shopSettings={shopSettings}
                          source="OUTSTANDING"
                        />
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-9"
                        >
                          <Link href={`/customers/${row.customerId}`}>
                            <Eye className="h-3.5 w-3.5" />
                            Account
                          </Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
