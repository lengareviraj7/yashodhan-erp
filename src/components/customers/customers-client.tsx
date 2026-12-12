"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Edit3,
  Eye,
  IndianRupee,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Store,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { SendWhatsAppButton } from "@/components/whatsapp/send-whatsapp-button";
import { formatDate, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type { BillingShopHeaderDTO } from "@/services/billing.service";
import type { ReminderInvoiceLine } from "@/lib/whatsapp/messages";
import type {
  CustomerDTO,
  CustomerListItemDTO,
  CustomerListSummaryDTO,
} from "@/services/customer.service";

interface CustomersClientProps {
  userRole: UserRole;
  initialCustomers: CustomerListItemDTO[];
  initialSummary: CustomerListSummaryDTO;
  initialVillages: string[];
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
  openInvoicesByCustomer?: Record<string, ReminderInvoiceLine[]>;
}

function balanceToneClass(paise: number) {
  if (paise > 0) return "text-[#D99B32]";
  if (paise < 0) return "text-[#2787C9]";
  return "text-[#229B70]";
}

export function CustomersClient({
  userRole,
  initialCustomers,
  initialSummary,
  initialVillages,
  shopSettings = {
    companyName: "Yashodhan Garments",
    upiId: "",
    upiName: "",
    bankName: "",
    bankAccountNo: "",
    bankIfsc: "",
  },
  openInvoicesByCustomer = {},
}: CustomersClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "customers:manage");

  const [customers, setCustomers] =
    useState<CustomerListItemDTO[]>(initialCustomers);
  const [summary, setSummary] =
    useState<CustomerListSummaryDTO>(initialSummary);
  const [villages, setVillages] = useState<string[]>(initialVillages);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [villageFilter, setVillageFilter] = useState("ALL");

  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerDTO | null>(
    null
  );

  const isFirstRender = useRef(true);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (balanceFilter !== "ALL") qs.set("balanceStatus", balanceFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (villageFilter !== "ALL") qs.set("village", villageFilter);

      const res = await fetch(`/api/customers?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Load failed",
          description: data.error || "Unable to fetch retail customers.",
          variant: "error",
        });
        return;
      }

      setCustomers(data.customers || []);
      if (data.summary) setSummary(data.summary);
      if (data.villages) setVillages(data.villages);
    } finally {
      setLoading(false);
    }
  }, [search, balanceFilter, statusFilter, villageFilter, toast]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchCustomers();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  function openCreate() {
    setEditingCustomer(null);
    setFormOpen(true);
  }

  function openEdit(c: CustomerDTO) {
    setEditingCustomer(c);
    setFormOpen(true);
  }

  function clearFilters() {
    setSearch("");
    setBalanceFilter("ALL");
    setStatusFilter("ALL");
    setVillageFilter("ALL");
  }

  const hasFilters =
    Boolean(search.trim()) ||
    balanceFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    villageFilter !== "ALL";

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Customers (Retail Clothing Shops)"
        description="Wholesale buyer directory, village-wise accounts, purchase history, and khata balances."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchCustomers()}
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
            {canManage && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Customer Shop
              </Button>
            )}
          </>
        }
      />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Retail Shops"
          value={summary.totalCustomers}
          subtitle={`${summary.activeCustomers} active • ${summary.inactiveCustomers} inactive`}
          icon={Store}
          tone="sky"
        />
        <StatCard
          title="Total Outstanding"
          value={formatPaiseINR(summary.totalReceivablePaise)}
          subtitle={`${summary.customersWithPendingCount} shop(s) with pending due`}
          icon={Wallet}
          tone={summary.totalReceivablePaise > 0 ? "warning" : "success"}
        />
        <StatCard
          title="Total Purchases"
          value={formatPaiseINR(summary.totalInvoicedPaise)}
          subtitle="Lifetime billed wholesale value"
          icon={IndianRupee}
          tone="sky"
        />
        <StatCard
          title="Total Payments"
          value={formatPaiseINR(summary.totalCollectedPaise)}
          subtitle={
            summary.totalAdvanceCreditPaise > 0
              ? `Advance credit: ${formatPaiseINR(summary.totalAdvanceCreditPaise)}`
              : "Collected from retailers"
          }
          icon={CheckCircle2}
          tone="success"
        />
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shop name, mobile, village, owner..."
              className="pl-9"
              aria-label="Search customers by shop name, mobile, or village"
            />
          </div>

          <div className="lg:col-span-3">
            <NativeSelect
              value={balanceFilter}
              onChange={(e) => setBalanceFilter(e.target.value)}
              aria-label="Filter by pending balance"
            >
              <option value="ALL">All Balances</option>
              <option value="PENDING">Pending Balance (&gt; ₹0)</option>
              <option value="SETTLED">Settled (₹0 Due)</option>
              <option value="ADVANCE">Advance Credit (&lt; ₹0)</option>
            </NativeSelect>
          </div>

          <div className="lg:col-span-2">
            <NativeSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by active status"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Shops</option>
              <option value="INACTIVE">Inactive Shops</option>
            </NativeSelect>
          </div>

          <div className="lg:col-span-2">
            <NativeSelect
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              aria-label="Filter by village"
            >
              <option value="ALL">All Villages</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {hasFilters && (
          <div className="mt-2.5 flex items-center justify-between text-xs text-[#718096]">
            <span>Showing {customers.length} matching retailer(s)</span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-semibold text-[#1B679D] hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Customer List */}
      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No retail shops found"
          description={
            hasFilters
              ? "No customers match your current search or balance filters."
              : "Add your first wholesale retail clothing shop to track bills, payments, and khata statements."
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Reset Filters
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Customer Shop
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Mobile Cards (< md) — optimized for iPhone 14 Pro */}
          <div className="space-y-3 md:hidden">
            {customers.map((c) => {
              const locParts = [c.village, c.city, c.district]
                .filter(Boolean)
                .join(", ");
              return (
                <div
                  key={c._id}
                  className="rounded-xl border border-[#E4ECF2] bg-white p-4 shadow-[0_1px_2px_rgba(36,52,71,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/customers/${c._id}`}
                          className="text-base font-semibold text-[#1B679D] hover:underline"
                        >
                          {c.shopName}
                        </Link>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {c.customerCode}
                        </Badge>
                      </div>
                      {c.ownerName && (
                        <p className="mt-0.5 text-xs font-medium text-[#243447]">
                          Owner: {c.ownerName}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#718096]">
                        {c.phone && (
                          <a
                            href={`tel:${c.phone}`}
                            className="inline-flex items-center gap-1 text-[#1B679D] hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            {c.phone}
                          </a>
                        )}
                        {locParts && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {locParts}
                          </span>
                        )}
                      </div>
                    </div>
                    <StatusBadge status={c.isActive ? "ACTIVE" : "INACTIVE"} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
                    <div>
                      <p className="text-[#718096]">Total Bills</p>
                      <p className="font-semibold tabular-nums text-[#243447]">
                        {c.totalBills}
                        {c.lastPurchaseDate ? (
                          <span className="ml-1 font-normal text-[11px] text-[#718096]">
                            ({formatDate(c.lastPurchaseDate)})
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Outstanding</p>
                      <p
                        className={`font-bold tabular-nums ${balanceToneClass(c.outstandingBalancePaise)}`}
                      >
                        {formatPaiseINR(c.outstandingBalancePaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Purchases</p>
                      <p className="font-medium tabular-nums text-[#243447]">
                        {formatPaiseINR(c.totalInvoicedPaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Payments</p>
                      <p className="font-medium tabular-nums text-[#229B70]">
                        {formatPaiseINR(c.totalPaidPaise)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    <Button asChild size="sm" className="flex-1">
                      <Link href={`/customers/${c._id}`}>
                        <Eye className="h-3.5 w-3.5" />
                        Open Account
                      </Link>
                    </Button>
                    <SendWhatsAppButton
                      mode="reminder"
                      customerId={c._id}
                      customerName={c.shopName}
                      customerPhone={c.phone}
                      totalOutstandingPaise={c.outstandingBalancePaise}
                      unpaidInvoices={openInvoicesByCustomer[c._id] ?? []}
                      shopSettings={shopSettings}
                      source="CUSTOMERS_LIST"
                      label="WhatsApp"
                    />
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(c)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#E4ECF2] bg-white shadow-[0_1px_2px_rgba(36,52,71,0.04)] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                <tr>
                  <th className="px-4 py-3 font-medium">Retail Shop</th>
                  <th className="px-3 py-3 font-medium">Owner</th>
                  <th className="px-3 py-3 font-medium">Mobile</th>
                  <th className="px-3 py-3 font-medium">Village / City</th>
                  <th className="px-3 py-3 text-right font-medium">
                    Total Bills
                  </th>
                  <th className="px-3 py-3 text-right font-medium">
                    Total Purchases
                  </th>
                  <th className="px-3 py-3 text-right font-medium">
                    Total Payments
                  </th>
                  <th className="px-3 py-3 text-right font-medium">
                    Outstanding Balance
                  </th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4ECF2]">
                {customers.map((c) => (
                  <tr key={c._id} className="hover:bg-[#F7FAFC]/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/customers/${c._id}`}
                        className="font-semibold text-[#1B679D] hover:underline"
                      >
                        {c.shopName}
                      </Link>
                      <p className="font-mono text-[11px] text-[#718096]">
                        {c.customerCode}
                        {c.gstin ? ` • ${c.gstin}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-[#243447]">
                      {c.ownerName || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-[#243447]">
                      {c.phone || "—"}
                    </td>
                    <td className="px-3 py-3 text-[#243447]">
                      <span>{c.village || c.city || "—"}</span>
                      {(c.city || c.district) && c.village && (
                        <p className="text-[11px] text-[#718096]">
                          {[c.city, c.district].filter(Boolean).join(", ")}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-[#243447]">
                      {c.totalBills}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-[#243447]">
                      {formatPaiseINR(c.totalInvoicedPaise)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-[#229B70]">
                      {formatPaiseINR(c.totalPaidPaise)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums ${balanceToneClass(c.outstandingBalancePaise)}`}
                    >
                      {formatPaiseINR(c.outstandingBalancePaise)}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        status={c.isActive ? "ACTIVE" : "INACTIVE"}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-start gap-1.5">
                        <SendWhatsAppButton
                          mode="reminder"
                          customerId={c._id}
                          customerName={c.shopName}
                          customerPhone={c.phone}
                          totalOutstandingPaise={c.outstandingBalancePaise}
                          unpaidInvoices={openInvoicesByCustomer[c._id] ?? []}
                          shopSettings={shopSettings}
                          source="CUSTOMERS_LIST"
                          label="WhatsApp"
                          className="h-8 border-[#BFE6D6] bg-[#ECF8F3] px-2.5 text-xs text-[#166E4F] hover:bg-[#DCF2E9]"
                        />
                        <Button asChild size="sm" variant="outline" className="h-8 px-2.5 text-xs">
                          <Link href={`/customers/${c._id}`}>
                            <Eye className="h-3.5 w-3.5" />
                            Account
                          </Link>
                        </Button>
                        {canManage && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            onClick={() => openEdit(c)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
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

      <CustomerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingCustomer={editingCustomer}
        onSaved={() => void fetchCustomers()}
      />
    </div>
  );
}
