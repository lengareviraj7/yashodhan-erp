"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CreditCard,
  Eye,
  Layers,
  Plus,
  Receipt,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveDataView,
  type DataColumn,
} from "@/components/shared/responsive-data-view";
import {
  PurchaseFormDialog,
  type PurchaseMaterialOption,
  type PurchaseSupplierOption,
} from "@/components/purchases/purchase-form-dialog";
import { PurchaseDetailDialog } from "@/components/purchases/purchase-detail-dialog";
import { formatDate, formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { TaxCategoryConfig } from "@/lib/domain/settings-defaults";
import type { UserRole } from "@/types/next-auth";
import type { FabricPurchaseDTO } from "@/services/purchase.service";

interface PurchasesClientProps {
  userRole: UserRole;
  companyStateCode: string;
  taxCategories?: TaxCategoryConfig[];
  suppliers: PurchaseSupplierOption[];
  materials: PurchaseMaterialOption[];
  initialPurchases: FabricPurchaseDTO[];
  initialOpenCreate?: boolean;
  defaultSupplierId?: string;
  defaultRawMaterialId?: string;
}

export function PurchasesClient({
  userRole,
  companyStateCode,
  taxCategories,
  suppliers,
  materials,
  initialPurchases,
  initialOpenCreate = false,
  defaultSupplierId,
  defaultRawMaterialId,
}: PurchasesClientProps) {
  const { toast } = useToast();
  const canCreate = hasPermission(userRole, "purchases:create");

  const [purchases, setPurchases] =
    useState<FabricPurchaseDTO[]>(initialPurchases);
  const [supplierOptions, setSupplierOptions] =
    useState<PurchaseSupplierOption[]>(suppliers);
  const [materialOptions, setMaterialOptions] =
    useState<PurchaseMaterialOption[]>(materials);

  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(
    Boolean(initialOpenCreate && canCreate)
  );
  const [formKey, setFormKey] = useState(1);
  const [detailPurchase, setDetailPurchase] =
    useState<FabricPurchaseDTO | null>(null);

  async function refreshAll(
    nextSupplier = supplierFilter,
    nextPayment = paymentFilter,
    nextFrom = fromDate,
    nextTo = toDate
  ) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextSupplier !== "ALL") qs.set("supplierId", nextSupplier);
      if (nextPayment !== "ALL") qs.set("paymentStatus", nextPayment);
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);

      const [purRes, supRes, matRes] = await Promise.all([
        fetch(`/api/raw-purchases?${qs.toString()}`),
        fetch("/api/suppliers?partyType=FABRIC_SUPPLIER&activeOnly=true"),
        fetch("/api/raw-materials?activeOnly=true"),
      ]);

      if (purRes.ok) {
        const purData = await purRes.json();
        setPurchases(purData.purchases || []);
      } else {
        const err = await purRes.json();
        toast({
          title: "Could not refresh purchases",
          description: err.error || "Please try again.",
          variant: "error",
        });
      }

      if (supRes.ok) {
        const supData = await supRes.json();
        setSupplierOptions(supData.suppliers || []);
      }
      if (matRes.ok) {
        const matData = await matRes.json();
        setMaterialOptions(matData.materials || []);
      }
    } finally {
      setLoading(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (supplierFilter !== "ALL" && p.supplierId !== supplierFilter)
        return false;
      if (paymentFilter !== "ALL" && p.paymentStatus !== paymentFilter)
        return false;
      if (!q) return true;
      return (
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.supplierInvoiceNo.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        p.items.some(
          (it) =>
            it.materialName.toLowerCase().includes(q) ||
            it.code.toLowerCase().includes(q) ||
            it.color.toLowerCase().includes(q)
        )
      );
    });
  }, [purchases, search, supplierFilter, paymentFilter]);

  const metrics = useMemo(() => {
    let totalAmountPaise = 0;
    let totalPaidPaise = 0;
    let totalOutstandingPaise = 0;
    let totalMetres = 0;

    for (const p of filtered) {
      if (p.status === "CANCELLED") continue;
      totalAmountPaise += p.grandTotalPaise;
      totalPaidPaise += p.paidAmountPaise;
      totalOutstandingPaise += p.balancePayablePaise;
      for (const it of p.items) {
        if (it.unit === "METER") totalMetres += it.quantity;
      }
    }

    return {
      count: filtered.length,
      totalAmountPaise,
      totalPaidPaise,
      totalOutstandingPaise,
      totalMetres,
    };
  }, [filtered]);

  const columns: DataColumn<FabricPurchaseDTO>[] = [
    {
      id: "purNo",
      header: "Purchase #",
      cell: (p) => (
        <div>
          <button
            type="button"
            onClick={() => setDetailPurchase(p)}
            className="font-mono text-xs font-semibold text-[#2787C9] hover:underline"
          >
            {p.purchaseNumber}
          </button>
          {p.supplierInvoiceNo && (
            <p className="text-[11px] text-[#718096]">
              Bill: {p.supplierInvoiceNo}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "date",
      header: "Date",
      cell: (p) => (
        <span className="text-xs text-[#718096]">
          {formatDate(p.purchaseDate)}
        </span>
      ),
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: (p) => (
        <Link
          href={`/suppliers/${p.supplierId}`}
          className="font-semibold text-[#243447] hover:text-[#2787C9] hover:underline"
        >
          {p.supplierName}
        </Link>
      ),
    },
    {
      id: "items",
      header: "Fabrics Purchased",
      cell: (p) => (
        <div className="max-w-xs space-y-0.5 text-xs">
          {p.items.map((it, idx) => (
            <p key={`${it.rawMaterialId}-${idx}`} className="truncate text-[#243447]">
              {it.materialName}
              {it.color ? ` (${it.color})` : ""} —{" "}
              <span className="font-semibold">
                {formatNumber(it.quantity)}{" "}
                {it.unit === "METER" ? "m" : it.unit.toLowerCase()}
              </span>
            </p>
          ))}
        </div>
      ),
    },
    {
      id: "adjust",
      header: "Disc. / Charges",
      align: "right",
      cell: (p) => (
        <div className="text-[11px] text-[#718096]">
          {p.discountPaise > 0 && (
            <p className="text-[#229B70]">
              -{formatPaiseINR(p.discountPaise, false)}
            </p>
          )}
          {p.otherChargesPaise > 0 && (
            <p>+{formatPaiseINR(p.otherChargesPaise, false)}</p>
          )}
          {p.discountPaise === 0 && p.otherChargesPaise === 0 && "—"}
        </div>
      ),
    },
    {
      id: "total",
      header: "Total Amount",
      align: "right",
      cellClassName: "font-bold text-[#243447]",
      cell: (p) => formatPaiseINR(p.grandTotalPaise),
    },
    {
      id: "paid",
      header: "Paid",
      align: "right",
      cellClassName: "text-[#229B70]",
      cell: (p) => formatPaiseINR(p.paidAmountPaise),
    },
    {
      id: "outstanding",
      header: "Outstanding",
      align: "right",
      cell: (p) => (
        <div className="flex flex-col items-end gap-1">
          <span
            className={`font-semibold ${
              p.balancePayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
            }`}
          >
            {formatPaiseINR(p.balancePayablePaise)}
          </span>
          <StatusBadge status={p.paymentStatus} />
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (p) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDetailPurchase(p)}
          >
            <Eye className="h-3.5 w-3.5" />
            Bill
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <Link
              href={`/suppliers/${p.supplierId}`}
              aria-label={`Open ${p.supplierName} ledger`}
            >
              <BookOpen className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Raw Material Purchases"
        description="Record fabric purchase bills with discount, other charges, GST, and supplier payable postings."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/raw-materials">
                <Layers className="h-4 w-4" />
                Raw Materials
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/suppliers">
                <BookOpen className="h-4 w-4" />
                Supplier Ledgers
              </Link>
            </Button>
            {canCreate && (
              <Button
                onClick={() => {
                  setFormKey((k) => k + 1);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                New Fabric Purchase
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Purchases"
          value={formatPaiseINR(metrics.totalAmountPaise)}
          subtitle={`${metrics.count} bills in view`}
          icon={ShoppingCart}
          tone="sky"
        />
        <StatCard
          title="Total Paid"
          value={formatPaiseINR(metrics.totalPaidPaise)}
          subtitle="Settled at purchase or separately"
          icon={CreditCard}
          tone="success"
        />
        <StatCard
          title="Outstanding Payable"
          value={formatPaiseINR(metrics.totalOutstandingPaise)}
          subtitle="Pending against these bills"
          icon={Wallet}
          tone={metrics.totalOutstandingPaise > 0 ? "warning" : "success"}
        />
        <StatCard
          title="Fabric Inwarded"
          value={`${formatNumber(Number(metrics.totalMetres.toFixed(2)))} m`}
          subtitle="Total metres across filtered bills"
          icon={Receipt}
          tone="sky"
        />
      </div>

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search purchase #, bill #, supplier, fabric, or colour..."
      >
        <NativeSelect
          className="sm:w-48"
          value={supplierFilter}
          onChange={(e) => {
            const val = e.target.value;
            setSupplierFilter(val);
            void refreshAll(val, paymentFilter, fromDate, toDate);
          }}
        >
          <option value="ALL">All Suppliers</option>
          {supplierOptions.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          className="sm:w-40"
          value={paymentFilter}
          onChange={(e) => {
            const val = e.target.value;
            setPaymentFilter(val);
            void refreshAll(supplierFilter, val, fromDate, toDate);
          }}
        >
          <option value="ALL">All Payment Status</option>
          <option value="PAID">Paid</option>
          <option value="PARTIAL">Partial</option>
          <option value="UNPAID">Credit Due</option>
        </NativeSelect>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            type="date"
            aria-label="Purchase from date"
            className="sm:w-36"
            value={fromDate}
            onChange={(e) => {
              const val = e.target.value;
              setFromDate(val);
              void refreshAll(supplierFilter, paymentFilter, val, toDate);
            }}
          />
          <Input
            type="date"
            aria-label="Purchase to date"
            className="sm:w-36"
            value={toDate}
            onChange={(e) => {
              const val = e.target.value;
              setToDate(val);
              void refreshAll(supplierFilter, paymentFilter, fromDate, val);
            }}
          />
          {(fromDate || toDate || supplierFilter !== "ALL" || paymentFilter !== "ALL") && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSupplierFilter("ALL");
                setPaymentFilter("ALL");
                setFromDate("");
                setToDate("");
                void refreshAll("ALL", "ALL", "", "");
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </FilterToolbar>

      <ResponsiveDataView
        data={filtered}
        columns={columns}
        keyExtractor={(p) => p._id}
        loading={loading}
        emptyState={
          <EmptyState
            icon={<ShoppingCart className="h-5 w-5" />}
            title="No fabric purchases recorded yet"
            description="Record your first fabric purchase to add raw material stock in metres and credit the supplier's ledger."
            action={
              canCreate ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setFormKey((k) => k + 1);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  New Fabric Purchase
                </Button>
              ) : undefined
            }
          />
        }
        renderMobileCard={(p) => (
          <Card>
            <CardContent className="space-y-3 p-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setDetailPurchase(p)}
                    className="font-mono text-sm font-semibold text-[#2787C9]"
                  >
                    {p.purchaseNumber}
                  </button>
                  <Link
                    href={`/suppliers/${p.supplierId}`}
                    className="mt-0.5 block truncate text-sm font-semibold text-[#243447]"
                  >
                    {p.supplierName}
                  </Link>
                  <p className="text-[#718096]">
                    {formatDate(p.purchaseDate)}
                    {p.supplierInvoiceNo ? ` • Bill #${p.supplierInvoiceNo}` : ""}
                  </p>
                </div>
                <StatusBadge status={p.paymentStatus} />
              </div>

              <div className="space-y-1 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                {p.items.map((it, idx) => (
                  <p key={`${it.rawMaterialId}-${idx}`} className="text-[#243447]">
                    {it.materialName}
                    {it.color ? ` (${it.color})` : ""} —{" "}
                    <span className="font-semibold">
                      {formatNumber(it.quantity)}{" "}
                      {it.unit === "METER" ? "m" : it.unit.toLowerCase()}
                    </span>
                  </p>
                ))}
                {(p.discountPaise > 0 || p.otherChargesPaise > 0) && (
                  <p className="text-[11px] text-[#718096]">
                    {p.discountPaise > 0
                      ? `Discount: -${formatPaiseINR(p.discountPaise, false)}  `
                      : ""}
                    {p.otherChargesPaise > 0
                      ? `Charges: +${formatPaiseINR(p.otherChargesPaise, false)}`
                      : ""}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#69B6E6]/35 bg-[#EAF5FC]/50 p-2.5">
                <div>
                  <p className="text-[#718096]">Total</p>
                  <p className="font-bold text-[#243447]">
                    {formatPaiseINR(p.grandTotalPaise, false)}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Paid</p>
                  <p className="font-semibold text-[#229B70]">
                    {formatPaiseINR(p.paidAmountPaise, false)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[#718096]">Due</p>
                  <p
                    className={`font-bold ${
                      p.balancePayablePaise > 0
                        ? "text-[#D99B32]"
                        : "text-[#229B70]"
                    }`}
                  >
                    {formatPaiseINR(p.balancePayablePaise, false)}
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setDetailPurchase(p)}
                >
                  <Eye className="h-4 w-4" />
                  View Bill
                </Button>
                <Button size="sm" variant="outline" className="flex-1" asChild>
                  <Link href={`/suppliers/${p.supplierId}`}>
                    <BookOpen className="h-4 w-4" />
                    Supplier Ledger
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      />

      <PurchaseFormDialog
        key={`new-pur-${formKey}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        companyStateCode={companyStateCode}
        taxCategories={taxCategories}
        suppliers={supplierOptions}
        materials={materialOptions}
        defaultSupplierId={defaultSupplierId}
        defaultRawMaterialId={defaultRawMaterialId}
        onCreated={() => refreshAll()}
      />

      <PurchaseDetailDialog
        open={Boolean(detailPurchase)}
        onOpenChange={(open) => {
          if (!open) setDetailPurchase(null);
        }}
        purchase={detailPurchase}
      />
    </div>
  );
}
