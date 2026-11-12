"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CreditCard,
  Edit3,
  Plus,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveDataView,
  type DataColumn,
} from "@/components/shared/responsive-data-view";
import { SupplierFormDialog } from "@/components/suppliers/supplier-form-dialog";
import { RecordSupplierPaymentDialog } from "@/components/suppliers/record-supplier-payment-dialog";
import { formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type { SupplierDTO } from "@/services/supplier.service";
import type { FabricPurchaseDTO } from "@/services/purchase.service";
import type { ProductionReceiptDTO } from "@/services/job-work.service";

interface SuppliersClientProps {
  userRole: UserRole;
  initialSuppliers: SupplierDTO[];
}

export function SuppliersClient({
  userRole,
  initialSuppliers,
}: SuppliersClientProps) {
  const { toast } = useToast();
  const canEdit = hasPermission(userRole, "suppliers:manage");
  const canCreatePurchase = hasPermission(userRole, "purchases:create");

  const [suppliers, setSuppliers] = useState<SupplierDTO[]>(initialSuppliers);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDTO | null>(
    null
  );

  // Payment modal
  const [payState, setPayState] = useState<{
    supplier: SupplierDTO;
    openPurchases: FabricPurchaseDTO[];
    openReceipts: ProductionReceiptDTO[];
    key: number;
  } | null>(null);
  const [loadingPayForId, setLoadingPayForId] = useState<string | null>(null);

  async function refreshSuppliers() {
    const res = await fetch("/api/suppliers");
    if (res.ok) {
      const data = await res.json();
      setSuppliers(data.suppliers || []);
    }
  }

  async function openPaymentModal(s: SupplierDTO) {
    setLoadingPayForId(s._id);
    try {
      const res = await fetch(`/api/suppliers/${s._id}/payments`);
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not load supplier bills",
          description: data.error || "Please try again.",
          variant: "error",
        });
        return;
      }
      setPayState((prev) => ({
        supplier: s,
        openPurchases: data.openPurchases || [],
        openReceipts: data.openReceipts || [],
        key: (prev?.key ?? 0) + 1,
      }));
    } finally {
      setLoadingPayForId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === "ACTIVE" && !s.isActive) return false;
      if (statusFilter === "INACTIVE" && s.isActive) return false;
      if (typeFilter === "FABRIC_SUPPLIER" && s.partyType === "JOB_WORKER")
        return false;
      if (typeFilter === "JOB_WORKER" && s.partyType === "FABRIC_SUPPLIER")
        return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.gstin.toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, typeFilter, statusFilter]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let totalPurchasesPaise = 0;
    let totalPaidPaise = 0;
    let totalPayablePaise = 0;

    for (const s of suppliers) {
      if (s.isActive) activeCount++;
      totalPurchasesPaise += s.totalBilledPaise || 0;
      totalPaidPaise += s.totalPaidPaise || 0;
      totalPayablePaise += s.outstandingPayablePaise || 0;
    }

    return {
      activeCount,
      totalPurchasesPaise,
      totalPaidPaise,
      totalPayablePaise,
    };
  }, [suppliers]);

  function openCreate() {
    setEditingSupplier(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEdit(s: SupplierDTO) {
    setEditingSupplier(s);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  const columns: DataColumn<SupplierDTO>[] = [
    {
      id: "name",
      header: "Party Name",
      cell: (s) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/suppliers/${s._id}`}
              className="font-semibold text-[#243447] hover:text-[#2787C9] hover:underline"
            >
              {s.name}
            </Link>
            {!s.isActive && <Badge variant="secondary">Inactive</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-[#718096]">
            {s.contactPerson ? `${s.contactPerson}` : "Contact N/A"}
            {s.gstin ? ` • GSTIN: ${s.gstin}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "type",
      header: "Role",
      cell: (s) => (
        <Badge variant={s.partyType === "JOB_WORKER" ? "default" : "secondary"}>
          {s.partyType === "FABRIC_SUPPLIER"
            ? "Fabric Supplier"
            : s.partyType === "JOB_WORKER"
              ? "Job Worker"
              : "Both"}
        </Badge>
      ),
    },
    {
      id: "location",
      header: "City & Mobile",
      cell: (s) => (
        <span className="text-xs text-[#718096]">
          {s.city || "—"}
          {s.phone ? ` • ${s.phone}` : ""}
        </span>
      ),
    },
    {
      id: "billed",
      header: "Total Purchases",
      align: "right",
      cell: (s) => formatPaiseINR(s.totalBilledPaise),
    },
    {
      id: "paid",
      header: "Total Payments",
      align: "right",
      cellClassName: "text-[#229B70]",
      cell: (s) => formatPaiseINR(s.totalPaidPaise),
    },
    {
      id: "payable",
      header: "Outstanding",
      align: "right",
      cell: (s) => (
        <span
          className={`font-bold ${
            s.outstandingPayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
          }`}
        >
          {formatPaiseINR(s.outstandingPayablePaise)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (s) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" asChild>
            <Link href={`/suppliers/${s._id}`}>
              <BookOpen className="h-3.5 w-3.5" />
              Ledger
            </Link>
          </Button>
          {canEdit && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={loadingPayForId === s._id}
                onClick={() => openPaymentModal(s)}
              >
                <CreditCard className="h-3.5 w-3.5" />
                {loadingPayForId === s._id ? "..." : "Pay"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openEdit(s)}
                aria-label={`Edit ${s.name}`}
              >
                <Edit3 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fabric Suppliers & Garment Job-Workers"
        description="Manage textile mills, stitching units, payable ledgers, purchase bills, and supplier payments."
        actions={
          <>
            {canCreatePurchase && (
              <Button variant="outline" asChild>
                <Link href="/purchases?new=1">
                  <ShoppingCart className="h-4 w-4" />
                  Record Purchase
                </Link>
              </Button>
            )}
            {canEdit && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Supplier / Job-Worker
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Active Parties"
          value={metrics.activeCount}
          subtitle={`${suppliers.length} total suppliers & jobbers`}
          icon={Users}
          tone="sky"
        />
        <StatCard
          title="Total Purchases"
          value={formatPaiseINR(metrics.totalPurchasesPaise)}
          subtitle="Cumulative billed inward"
          icon={ShoppingCart}
          tone="sky"
        />
        <StatCard
          title="Total Payments"
          value={formatPaiseINR(metrics.totalPaidPaise)}
          subtitle="Total settled to parties"
          icon={CreditCard}
          tone="success"
        />
        <StatCard
          title="Current Outstanding"
          value={formatPaiseINR(metrics.totalPayablePaise)}
          subtitle="Opening + Purchases - Payments"
          icon={Wallet}
          tone={metrics.totalPayablePaise > 0 ? "warning" : "success"}
        />
      </div>

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search supplier name, contact, city, mobile, or GSTIN..."
      >
        <NativeSelect
          className="sm:w-48"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="ALL">All Roles</option>
          <option value="FABRIC_SUPPLIER">Fabric Suppliers</option>
          <option value="JOB_WORKER">Garment Job-Workers</option>
        </NativeSelect>

        <NativeSelect
          className="sm:w-36"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ALL">All Status</option>
        </NativeSelect>
      </FilterToolbar>

      <ResponsiveDataView
        data={filtered}
        columns={columns}
        keyExtractor={(s) => s._id}
        emptyState={
          <EmptyState
            icon={<Truck className="h-5 w-5" />}
            title="No suppliers or job-workers found"
            description="Add a fabric supplier or external tailoring unit to record purchases and manage payables."
            action={
              canEdit ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Add Supplier
                </Button>
              ) : undefined
            }
          />
        }
        renderMobileCard={(s) => (
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={`/suppliers/${s._id}`}
                    className="block truncate text-sm font-semibold text-[#243447] hover:text-[#2787C9]"
                  >
                    {s.name}
                  </Link>
                  <p className="mt-0.5 text-xs text-[#718096]">
                    {s.contactPerson ? `${s.contactPerson} • ` : ""}
                    {s.city || "Location N/A"}
                    {s.phone ? ` • ${s.phone}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!s.isActive && <Badge variant="secondary">Inactive</Badge>}
                  <Badge
                    variant={s.partyType === "JOB_WORKER" ? "default" : "secondary"}
                  >
                    {s.partyType === "FABRIC_SUPPLIER"
                      ? "Supplier"
                      : s.partyType === "JOB_WORKER"
                        ? "Job Worker"
                        : "Both"}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs">
                <div>
                  <p className="text-[#718096]">Purchases</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-[#243447]">
                    {formatPaiseINR(s.totalBilledPaise, false)}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Paid</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-[#229B70]">
                    {formatPaiseINR(s.totalPaidPaise, false)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[#718096]">Due</p>
                  <p
                    className={`mt-0.5 font-bold tabular-nums ${
                      s.outstandingPayablePaise > 0
                        ? "text-[#D99B32]"
                        : "text-[#229B70]"
                    }`}
                  >
                    {formatPaiseINR(s.outstandingPayablePaise, false)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="flex-1" asChild>
                  <Link href={`/suppliers/${s._id}`}>
                    <BookOpen className="h-4 w-4" />
                    Ledger
                  </Link>
                </Button>
                {canEdit && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      disabled={loadingPayForId === s._id}
                      onClick={() => openPaymentModal(s)}
                    >
                      <CreditCard className="h-4 w-4" />
                      {loadingPayForId === s._id ? "Loading..." : "Pay"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEdit(s)}
                      aria-label={`Edit ${s.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      />

      <SupplierFormDialog
        key={`${editingSupplier?._id ?? "new"}-${formKey}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        editingSupplier={editingSupplier}
        onSaved={(saved, isEdit) => {
          if (isEdit) {
            setSuppliers((prev) =>
              prev.map((x) => (x._id === saved._id ? saved : x))
            );
          } else {
            setSuppliers((prev) => [saved, ...prev]);
          }
        }}
      />

      <RecordSupplierPaymentDialog
        key={`${payState?.supplier._id ?? "pay"}-${payState?.key ?? 0}`}
        open={Boolean(payState)}
        onOpenChange={(open) => {
          if (!open) setPayState(null);
        }}
        supplier={payState?.supplier ?? null}
        openPurchases={payState?.openPurchases ?? []}
        openReceipts={payState?.openReceipts ?? []}
        onRecorded={refreshSuppliers}
      />
    </div>
  );
}
