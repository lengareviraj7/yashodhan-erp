"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Edit3,
  Layers,
  PackageCheck,
  PauseCircle,
  PlayCircle,
  Plus,
  Shirt,
  Tag,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SizeSetFormDialog } from "@/components/size-sets/size-set-form-dialog";
import { formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type { HydratedProductDTO } from "@/services/product.service";
import type { StandaloneSizeSetDTO } from "@/services/size-set.service";

interface SizeSetsClientProps {
  userRole: UserRole;
  initialSizeSets: StandaloneSizeSetDTO[];
  products: HydratedProductDTO[];
  initialProductId?: string;
}

export function SizeSetsClient({
  userRole,
  initialSizeSets,
  products,
  initialProductId = "",
}: SizeSetsClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "sizeSets:manage");

  const [sizeSets, setSizeSets] =
    useState<StandaloneSizeSetDTO[]>(initialSizeSets);

  const validInitialProductFilter = useMemo(() => {
    if (!initialProductId) return "ALL";
    return products.some((p) => p._id === initialProductId)
      ? initialProductId
      : "ALL";
  }, [initialProductId, products]);

  // Filters
  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState<string>(
    validInitialProductFilter
  );
  const [colorFilter, setColorFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editingSet, setEditingSet] = useState<StandaloneSizeSetDTO | null>(
    null
  );

  // Actions state
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<StandaloneSizeSetDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const colorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sizeSets) {
      const key = s.color.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, s.color.trim());
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [sizeSets]);

  const filteredSets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sizeSets.filter((ss) => {
      if (productFilter !== "ALL" && ss.productStyleId !== productFilter) {
        return false;
      }
      if (
        colorFilter !== "ALL" &&
        ss.color.toLowerCase() !== colorFilter.toLowerCase()
      ) {
        return false;
      }
      if (statusFilter === "ACTIVE" && !ss.isActive) return false;
      if (statusFilter === "PAUSED" && ss.isActive) return false;
      if (!q) return true;
      return (
        ss.name.toLowerCase().includes(q) ||
        ss.code.toLowerCase().includes(q) ||
        ss.productName.toLowerCase().includes(q) ||
        ss.styleCode.toLowerCase().includes(q) ||
        ss.color.toLowerCase().includes(q) ||
        ss.items.some((it) => it.sku.toLowerCase().includes(q))
      );
    });
  }, [sizeSets, search, productFilter, colorFilter, statusFilter]);

  const metrics = useMemo(() => {
    const activeSets = sizeSets.filter((s) => s.isActive);
    const readySets = activeSets.reduce(
      (sum, s) => sum + s.availableCompleteSets,
      0
    );
    const totalShirts =
      sizeSets.length > 0
        ? Math.round(
            sizeSets.reduce((sum, s) => sum + s.totalShirtsPerSet, 0) /
              sizeSets.length
          )
        : 0;
    const discountedCount = sizeSets.filter(
      (s) => s.discountAmountPaise > 0
    ).length;

    return {
      totalSets: sizeSets.length,
      activeCount: activeSets.length,
      readySets,
      avgShirts: totalShirts,
      discountedCount,
    };
  }, [sizeSets]);

  function openCreateModal() {
    setEditingSet(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEditModal(ss: StandaloneSizeSetDTO) {
    setEditingSet(ss);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function handleSaved(
    saved: StandaloneSizeSetDTO,
    isEdit: boolean,
    allCreated?: StandaloneSizeSetDTO[]
  ) {
    const incoming =
      allCreated && allCreated.length > 0 ? allCreated : [saved];
    setSizeSets((prev) => {
      // If saved became default, clear isDefault on sibling sets of same style+color
      const cleared = prev.map((item) => {
        const matchedDefault = incoming.find(
          (inc) =>
            inc.isDefault &&
            item._id !== inc._id &&
            item.productStyleId === inc.productStyleId &&
            item.color.toLowerCase() === inc.color.toLowerCase()
        );
        if (matchedDefault) {
          return { ...item, isDefault: false };
        }
        return item;
      });
      if (isEdit) {
        return cleared.map((item) => (item._id === saved._id ? saved : item));
      }
      return [...incoming, ...cleared];
    });
  }

  async function handleToggleActive(ss: StandaloneSizeSetDTO) {
    setTogglingId(ss._id);
    try {
      const res = await fetch(`/api/size-sets/${ss._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !ss.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not update status",
          description: data.error || "Failed to toggle size set status.",
          variant: "error",
        });
        return;
      }
      setSizeSets((prev) =>
        prev.map((item) => (item._id === ss._id ? data.sizeSet : item))
      );
      toast({
        title: data.sizeSet.isActive ? "Size Set activated" : "Size Set paused",
        description: `${data.sizeSet.name} (${data.sizeSet.color})`,
        variant: "info",
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/size-sets/${deleteTarget._id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not delete size set",
          description: data.error || "Action failed.",
          variant: "error",
        });
        return;
      }
      setSizeSets((prev) =>
        prev.filter((item) => item._id !== deleteTarget._id)
      );
      toast({
        title: "Size Set removed",
        description: `${deleteTarget.name} (${deleteTarget.styleCode} · ${deleteTarget.color}) archived.`,
        variant: "success",
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Size Set Management"
        description="Configure product and colour size assortments with dynamic wholesale pricing, set-level discounts, and live pack availability."
        badge={
          <Badge variant="default" className="gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Live Wholesale Sync
          </Badge>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/products">
                <Shirt className="h-4 w-4" />
                Product Catalog
              </Link>
            </Button>
            {canManage && (
              <Button
                onClick={openCreateModal}
                disabled={products.length === 0}
              >
                <Plus className="h-4 w-4" />
                Create Size Set
              </Button>
            )}
          </>
        }
      />

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Configured Size Sets"
          value={formatNumber(metrics.totalSets)}
          subtitle={`${metrics.activeCount} active for billing`}
          icon={Layers}
          tone="sky"
        />
        <StatCard
          title="Complete Sets Ready"
          value={formatNumber(metrics.readySets)}
          subtitle="Across active assortments"
          icon={PackageCheck}
          tone="success"
        />
        <StatCard
          title="Avg. Shirts / Set"
          value={`${metrics.avgShirts} pcs`}
          subtitle="Configurable per-size ratios"
          icon={Shirt}
          tone="neutral"
        />
        <StatCard
          title="Discounted Sets"
          value={formatNumber(metrics.discountedCount)}
          subtitle="With flat or % set discounts"
          icon={Tag}
          tone="sky"
        />
      </div>

      {/* Filters */}
      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by set name, code, product, colour, or SKU..."
      >
        <NativeSelect
          aria-label="Filter by product"
          className="sm:w-52"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
        >
          <option value="ALL">All Shirt Products</option>
          {products.map((p) => (
            <option key={p._id} value={p._id}>
              {p.styleCode} — {p.name}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by colour"
          className="sm:w-40"
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value)}
        >
          <option value="ALL">All Colours</option>
          {colorOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by set status"
          className="sm:w-36"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Sets</option>
          <option value="PAUSED">Paused Sets</option>
        </NativeSelect>
      </FilterToolbar>

      {/* Size Sets List */}
      {filteredSets.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="No Size Sets found"
          description={
            products.length === 0
              ? "Add a shirt product with colour and size variants before creating a Size Set."
              : sizeSets.length === 0
                ? "Create predefined shirt assortments (for example S=1, M=1, L=1, XL=1, XXL=1 or custom ratios) with automatic wholesale set pricing."
                : "Adjust your search or product/colour filters to see configured size sets."
          }
          action={
            products.length === 0 ? (
              <Button asChild>
                <Link href="/products">
                  <Plus className="h-4 w-4" />
                  Go to Products
                </Link>
              </Button>
            ) : canManage && sizeSets.length === 0 ? (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create First Size Set
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredSets.map((ss) => {
            const avgRatePaise =
              ss.totalShirtsPerSet > 0
                ? Math.round(ss.finalSetPricePaise / ss.totalShirtsPerSet)
                : 0;

            return (
              <Card
                key={ss._id}
                className={!ss.isActive ? "opacity-80" : ""}
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E4ECF2] bg-[#F7FAFC]">
                        {ss.referenceImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={ss.referenceImageUrl}
                            alt={ss.productName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Shirt className="h-6 w-6 text-[#69B6E6]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" className="font-mono">
                            {ss.styleCode}
                          </Badge>
                          <Badge variant="outline" className="font-mono">
                            {ss.code}
                          </Badge>
                          <Badge variant="secondary">{ss.color}</Badge>
                          {ss.isDefault && (
                            <Badge variant="success">Default Set</Badge>
                          )}
                          <StatusBadge
                            status={ss.isActive ? "ACTIVE" : "INACTIVE"}
                          />
                          {ss.productStatus !== "ACTIVE" && (
                            <Badge variant="warning">
                              Product: {ss.productStatus}
                            </Badge>
                          )}
                        </div>
                        <h2 className="truncate text-base font-bold text-[#243447]">
                          {ss.name}
                        </h2>
                        <p className="text-xs text-[#718096]">
                          {ss.productName} • {ss.fabricType}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-[#69B6E6]/35 bg-[#EAF5FC]/55 px-3.5 py-2 sm:block sm:text-right">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1B679D]">
                        Final Set Price
                      </span>
                      <div className="text-right">
                        <p className="text-lg font-bold tabular-nums text-[#2787C9]">
                          {formatPaiseINR(ss.finalSetPricePaise)}
                        </p>
                        <p className="text-[11px] tabular-nums text-[#718096]">
                          {ss.totalShirtsPerSet} shirts (
                          {formatPaiseINR(avgRatePaise, false)}/pc avg)
                        </p>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5">
                  {/* Size-wise breakdown */}
                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                        Size-Wise Price Breakdown ({ss.items.length} sizes ·{" "}
                        {ss.totalShirtsPerSet} pcs)
                      </span>
                      <span className="text-[11px] text-[#718096]">
                        Σ(Qty × Rate)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {ss.items.map((it) => (
                        <div
                          key={it.productVariantId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#E4ECF2] bg-white px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-[#1B679D]">
                              {it.size}
                            </span>{" "}
                            <span className="font-semibold text-[#243447]">
                              = {it.qty}
                            </span>{" "}
                            <span className="text-[#718096]">
                              × {formatPaiseINR(it.wholesaleRatePaise, false)}
                            </span>
                          </div>
                          <div className="text-right tabular-nums">
                            <span className="font-bold text-[#243447]">
                              {formatPaiseINR(it.lineTotalPaise, false)}
                            </span>
                            <span className="ml-1.5 text-[10px] text-[#718096]">
                              ({it.currentStock} in stk)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Calculated Price, Optional Discount, Ready Sets */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E4ECF2] bg-white p-3 text-xs">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase text-[#718096]">
                        Calculated Total
                      </span>
                      <span className="mt-0.5 block text-sm font-bold tabular-nums text-[#243447]">
                        {formatPaiseINR(ss.calculatedSetPricePaise)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase text-[#718096]">
                        Set Discount
                      </span>
                      <span
                        className={`mt-0.5 block text-sm font-bold tabular-nums ${
                          ss.discountAmountPaise > 0
                            ? "text-[#229B70]"
                            : "text-[#718096]"
                        }`}
                      >
                        {ss.discountAmountPaise > 0
                          ? `-${formatPaiseINR(ss.discountAmountPaise)}${
                              ss.discountType === "PERCENT"
                                ? ` (${(ss.discountPercentBps / 100).toFixed(1).replace(/\.0$/, "")}%)`
                                : ""
                            }`
                          : "None"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase text-[#718096]">
                        Complete Sets Ready
                      </span>
                      <span
                        className={`mt-0.5 block text-sm font-bold tabular-nums ${
                          ss.availableCompleteSets === 0
                            ? "text-[#D9534F]"
                            : ss.availableCompleteSets <= 5
                              ? "text-[#D99B32]"
                              : "text-[#229B70]"
                        }`}
                      >
                        {formatNumber(ss.availableCompleteSets)} sets
                        {ss.limitingSize ? (
                          <span className="ml-1 text-[10px] font-normal text-[#718096]">
                            ({ss.limitingSize})
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  {canManage && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4ECF2] pt-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(ss)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Set
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={togglingId === ss._id}
                          onClick={() => handleToggleActive(ss)}
                        >
                          {ss.isActive ? (
                            <>
                              <PauseCircle className="h-3.5 w-3.5" />
                              Pause
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3.5 w-3.5" />
                              Activate
                            </>
                          )}
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-[#D9534F] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                        onClick={() => setDeleteTarget(ss)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Size Set Modal */}
      {canManage && (
        <SizeSetFormDialog
          key={`${editingSet?._id ?? "new"}-${formKey}`}
          open={formOpen}
          onOpenChange={setFormOpen}
          products={products}
          editingSet={editingSet}
          initialProductId={productFilter !== "ALL" ? productFilter : initialProductId}
          onSaved={handleSaved}
        />
      )}

      {/* Delete / Archive Size Set Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null);
        }}
        title={`Remove Size Set "${deleteTarget?.name}"?`}
        description={`"${deleteTarget?.name}" (${deleteTarget?.styleCode} · ${deleteTarget?.color}) will be archived from active wholesale billing. Historical invoices keep their recorded line items intact.`}
        confirmLabel="Remove Size Set"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
