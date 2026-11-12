"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Eye,
  Layers,
  Plus,
  Ruler,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { RawMaterialFormDialog } from "@/components/raw-materials/raw-material-form-dialog";
import { StockAdjustDialog } from "@/components/raw-materials/stock-adjust-dialog";
import { formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import {
  mergeDistinctStrings,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import type { UserRole } from "@/types/next-auth";
import type { HydratedRawMaterialDTO } from "@/services/raw-material.service";

interface RawMaterialsClientProps {
  userRole: UserRole;
  taxCategories?: TaxCategoryConfig[];
  defaultGstRate?: number;
  defaultReorderLevel?: number;
  fabricTypes?: string[];
  colorCatalog?: string[];
  initialMaterials: HydratedRawMaterialDTO[];
}

function formatUnitShort(unit: string): string {
  if (unit === "METER") return "m";
  if (unit === "KG") return "kg";
  return "pcs";
}

function formatSignedQty(qty: number, unit: string): string {
  const short = formatUnitShort(unit);
  if (qty > 0) return `+${formatNumber(qty)} ${short}`;
  if (qty < 0) return `${formatNumber(qty)} ${short}`;
  return `0 ${short}`;
}

export function RawMaterialsClient({
  userRole,
  taxCategories,
  defaultGstRate,
  defaultReorderLevel,
  fabricTypes,
  colorCatalog,
  initialMaterials,
}: RawMaterialsClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "rawMaterials:manage");
  const canCreatePurchase = hasPermission(userRole, "purchases:create");

  const [materials, setMaterials] =
    useState<HydratedRawMaterialDTO[]>(initialMaterials);
  const [search, setSearch] = useState("");
  const [materialTypeFilter, setMaterialTypeFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loadingPeriod, setLoadingPeriod] = useState(false);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editingMaterial, setEditingMaterial] =
    useState<HydratedRawMaterialDTO | null>(null);
  const [adjustTarget, setAdjustTarget] =
    useState<HydratedRawMaterialDTO | null>(null);
  const [adjustKey, setAdjustKey] = useState(0);

  async function refreshMaterials(nextFrom = fromDate, nextTo = toDate) {
    setLoadingPeriod(true);
    try {
      const qs = new URLSearchParams();
      qs.set("includeInactive", "true");
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);

      const res = await fetch(`/api/raw-materials?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Refresh failed",
          description: data.error || "Unable to load raw material inventory.",
          variant: "error",
        });
        return;
      }
      setMaterials(data.materials || []);
    } finally {
      setLoadingPeriod(false);
    }
  }

  const formFabricOptions = useMemo(
    () =>
      mergeDistinctStrings(
        fabricTypes,
        materials.map((m) => m.fabricType)
      ),
    [fabricTypes, materials]
  );

  const formColorOptions = useMemo(
    () =>
      mergeDistinctStrings(
        colorCatalog,
        materials.map((m) => m.color)
      ),
    [colorCatalog, materials]
  );

  const colorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of materials) {
      const c = m.color.trim();
      if (c && !map.has(c.toLowerCase())) {
        map.set(c.toLowerCase(), c);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (statusFilter === "ACTIVE" && !m.isActive) return false;
      if (statusFilter === "INACTIVE" && m.isActive) return false;
      if (materialTypeFilter !== "ALL" && m.materialType !== materialTypeFilter)
        return false;
      if (
        colorFilter !== "ALL" &&
        m.color.trim().toLowerCase() !== colorFilter.toLowerCase()
      ) {
        return false;
      }
      if (stockFilter !== "ALL" && m.stockStatus !== stockFilter) return false;
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.fabricType.toLowerCase().includes(q) ||
        m.color.toLowerCase().includes(q)
      );
    });
  }, [
    materials,
    search,
    materialTypeFilter,
    colorFilter,
    stockFilter,
    statusFilter,
  ]);

  const metrics = useMemo(() => {
    const active = materials.filter((m) => m.isActive);
    let totalMetres = 0;
    let totalValuationPaise = 0;
    let lowOrOutCount = 0;

    for (const m of active) {
      if (m.unit === "METER") {
        totalMetres += m.currentStock;
      }
      totalValuationPaise += m.valuationPaise;
      if (m.stockStatus !== "IN_STOCK") {
        lowOrOutCount++;
      }
    }

    return {
      activeCount: active.length,
      totalCount: materials.length,
      totalMetres,
      totalValuationPaise,
      lowOrOutCount,
    };
  }, [materials]);

  function openCreateDialog() {
    setEditingMaterial(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEditDialog(m: HydratedRawMaterialDTO) {
    setEditingMaterial(m);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openAdjustDialog(m: HydratedRawMaterialDTO) {
    setAdjustTarget(m);
    setAdjustKey((k) => k + 1);
  }

  const columns: DataColumn<HydratedRawMaterialDTO>[] = [
    {
      id: "fabric",
      header: "Fabric & Code",
      cell: (m) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/raw-materials/${m._id}`}
              className="font-semibold text-[#243447] hover:text-[#2787C9] hover:underline"
            >
              {m.name}
            </Link>
            {!m.isActive && <Badge variant="secondary">Inactive</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-[#718096]">
            <span className="font-mono font-medium text-[#2787C9]">{m.code}</span>{" "}
            • {m.fabricType || m.materialType}
          </p>
        </div>
      ),
    },
    {
      id: "color",
      header: "Colour",
      cell: (m) =>
        m.color ? (
          <Badge variant="outline">{m.color}</Badge>
        ) : (
          <span className="text-xs text-[#718096]">—</span>
        ),
    },
    {
      id: "opening",
      header: "Opening",
      align: "right",
      cell: (m) => (
        <span className="text-xs text-[#718096]">
          {formatNumber(m.openingStockQty)} {formatUnitShort(m.unit)}
        </span>
      ),
    },
    {
      id: "inward",
      header: "Inward",
      align: "right",
      cell: (m) => (
        <span className="text-xs font-medium text-[#229B70]">
          +{formatNumber(m.totalInwardQty)} {formatUnitShort(m.unit)}
        </span>
      ),
    },
    {
      id: "issued",
      header: "Issued",
      align: "right",
      cell: (m) => (
        <span className="text-xs text-[#556477]">
          {m.totalIssuedQty > 0 ? `-${formatNumber(m.totalIssuedQty)}` : "0"}{" "}
          {formatUnitShort(m.unit)}
        </span>
      ),
    },
    {
      id: "adjustments",
      header: "Adjustments",
      align: "right",
      cell: (m) => (
        <span
          className={`text-xs ${
            m.adjustmentsQty > 0
              ? "text-[#229B70]"
              : m.adjustmentsQty < 0
                ? "text-[#D9534F]"
                : "text-[#718096]"
          }`}
        >
          {formatSignedQty(m.adjustmentsQty, m.unit)}
        </span>
      ),
    },
    {
      id: "available",
      header: "Available",
      align: "right",
      cell: (m) => (
        <div className="flex flex-col items-end gap-1">
          <span className="font-bold text-[#243447]">
            {formatNumber(m.currentStock)} {formatUnitShort(m.unit)}
          </span>
          <StatusBadge
            status={m.stockStatus}
            label={
              m.stockStatus === "OUT_OF_STOCK"
                ? "Out"
                : m.stockStatus === "LOW_STOCK"
                  ? `Low (≤${m.reorderLevel})`
                  : "In Stock"
            }
          />
        </div>
      ),
    },
    {
      id: "avgCost",
      header: "Avg Cost",
      align: "right",
      cell: (m) => (
        <span className="text-xs text-[#243447]">
          {formatPaiseINR(m.avgCostPerUnitPaise)}/{formatUnitShort(m.unit)}
        </span>
      ),
    },
    {
      id: "valuation",
      header: "Valuation",
      align: "right",
      cellClassName: "font-semibold text-[#2787C9]",
      cell: (m) => formatPaiseINR(m.valuationPaise),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (m) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" asChild>
            <Link href={`/raw-materials/${m._id}`}>
              <Eye className="h-3.5 w-3.5" />
              View
            </Link>
          </Button>
          {canManage && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openAdjustDialog(m)}
                aria-label={`Adjust stock for ${m.code}`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                Adjust
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openEditDialog(m)}
                aria-label={`Edit ${m.code}`}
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
        title="Raw Material Catalog & Inventory"
        description="Track raw fabrics in metres, opening stock, inward purchases, job-work issues, adjustments, average cost, and live valuation."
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
            {canManage && (
              <Button onClick={openCreateDialog}>
                <Plus className="h-4 w-4" />
                Add Raw Fabric
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Active Fabrics & Trims"
          value={metrics.activeCount}
          subtitle={`${metrics.totalCount} total catalog records`}
          icon={Layers}
          tone="sky"
        />
        <StatCard
          title="Available Fabric"
          value={`${formatNumber(Number(metrics.totalMetres.toFixed(2)))} m`}
          subtitle="Net metres currently in godown"
          icon={Ruler}
          tone="sky"
        />
        <StatCard
          title="Inventory Valuation"
          value={formatPaiseINR(metrics.totalValuationPaise)}
          subtitle="Weighted average cost basis"
          icon={Wallet}
          tone="success"
        />
        <StatCard
          title="Low / Out-of-Stock"
          value={metrics.lowOrOutCount}
          subtitle="Below configured reorder threshold"
          icon={AlertTriangle}
          tone={metrics.lowOrOutCount > 0 ? "warning" : "success"}
        />
      </div>

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search fabric name, code, colour, or type..."
      >
        <NativeSelect
          className="sm:w-36"
          value={materialTypeFilter}
          onChange={(e) => setMaterialTypeFilter(e.target.value)}
        >
          <option value="ALL">All Types</option>
          <option value="FABRIC">Fabrics</option>
          <option value="TRIM">Trims</option>
        </NativeSelect>

        <NativeSelect
          className="sm:w-36"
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
          className="sm:w-36"
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
        >
          <option value="ALL">All Stock</option>
          <option value="IN_STOCK">In Stock</option>
          <option value="LOW_STOCK">Low Stock</option>
          <option value="OUT_OF_STOCK">Out of Stock</option>
        </NativeSelect>

        <NativeSelect
          className="sm:w-32"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ALL">All Status</option>
        </NativeSelect>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            type="date"
            aria-label="Movement from date"
            className="sm:w-36"
            value={fromDate}
            onChange={(e) => {
              const val = e.target.value;
              setFromDate(val);
              void refreshMaterials(val, toDate);
            }}
          />
          <Input
            type="date"
            aria-label="Movement to date"
            className="sm:w-36"
            value={toDate}
            onChange={(e) => {
              const val = e.target.value;
              setToDate(val);
              void refreshMaterials(fromDate, val);
            }}
          />
          {(fromDate || toDate) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFromDate("");
                setToDate("");
                void refreshMaterials("", "");
              }}
            >
              Clear Dates
            </Button>
          )}
        </div>
      </FilterToolbar>

      {(fromDate || toDate) && (
        <div className="rounded-lg border border-[#69B6E6]/40 bg-[#EAF5FC]/70 px-3.5 py-2 text-xs text-[#243447]">
          Showing Inward, Issued, and Adjustments filtered between{" "}
          <span className="font-semibold">{fromDate || "start"}</span> and{" "}
          <span className="font-semibold">{toDate || "today"}</span>.
          Available metres and inventory valuation always reflect live closing balance.
        </div>
      )}

      <ResponsiveDataView
        data={filtered}
        columns={columns}
        keyExtractor={(m) => m._id}
        loading={loadingPeriod}
        emptyState={
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="No raw materials match these filters"
            description="Add your raw fabrics in metres to track opening stock, purchases, issues to tailors, and valuation."
            action={
              canManage ? (
                <Button size="sm" onClick={openCreateDialog}>
                  <Plus className="h-4 w-4" />
                  Add Raw Fabric
                </Button>
              ) : undefined
            }
          />
        }
        renderMobileCard={(m) => {
          const shortUnit = formatUnitShort(m.unit);
          return (
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/raw-materials/${m._id}`}
                      className="block truncate text-sm font-semibold text-[#243447] hover:text-[#2787C9]"
                    >
                      {m.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-[#718096]">
                      <span className="font-mono font-medium text-[#2787C9]">
                        {m.code}
                      </span>{" "}
                      • {m.fabricType || m.materialType}
                      {m.color ? ` • ${m.color}` : ""}
                    </p>
                  </div>
                  <StatusBadge
                    status={m.stockStatus}
                    label={
                      m.stockStatus === "OUT_OF_STOCK"
                        ? "Out"
                        : m.stockStatus === "LOW_STOCK"
                          ? "Low"
                          : "In Stock"
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#69B6E6]/35 bg-[#EAF5FC]/60 p-3 text-xs">
                  <div>
                    <p className="text-[#718096]">Available ({shortUnit})</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-[#243447]">
                      {formatNumber(m.currentStock)} {shortUnit}
                    </p>
                    <p className="text-[11px] text-[#718096]">
                      Avg: {formatPaiseINR(m.avgCostPerUnitPaise)}/{shortUnit}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#718096]">Valuation</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-[#2787C9]">
                      {formatPaiseINR(m.valuationPaise)}
                    </p>
                    <p className="text-[11px] text-[#718096]">
                      Min: {formatNumber(m.reorderLevel)} {shortUnit}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-center text-[11px]">
                  <div>
                    <p className="text-[#718096]">Opening</p>
                    <p className="font-semibold tabular-nums text-[#243447]">
                      {formatNumber(m.openingStockQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#718096]">Inward</p>
                    <p className="font-semibold tabular-nums text-[#229B70]">
                      +{formatNumber(m.totalInwardQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#718096]">Issued</p>
                    <p className="font-semibold tabular-nums text-[#243447]">
                      {formatNumber(m.totalIssuedQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#718096]">Adj.</p>
                    <p
                      className={`font-semibold tabular-nums ${
                        m.adjustmentsQty > 0
                          ? "text-[#229B70]"
                          : m.adjustmentsQty < 0
                            ? "text-[#D9534F]"
                            : "text-[#718096]"
                      }`}
                    >
                      {m.adjustmentsQty > 0
                        ? `+${formatNumber(m.adjustmentsQty)}`
                        : formatNumber(m.adjustmentsQty)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" className="flex-1" asChild>
                    <Link href={`/raw-materials/${m._id}`}>
                      <Eye className="h-4 w-4" />
                      Details
                    </Link>
                  </Button>
                  {canManage && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => openAdjustDialog(m)}
                      >
                        <ArrowUpDown className="h-4 w-4" />
                        Adjust
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditDialog(m)}
                        aria-label={`Edit ${m.code}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        }}
      />

      <RawMaterialFormDialog
        key={`${editingMaterial?._id ?? "new"}-${formKey}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        editingMaterial={editingMaterial}
        taxCategories={taxCategories}
        defaultGstRate={defaultGstRate}
        defaultReorderLevel={defaultReorderLevel}
        fabricTypes={formFabricOptions}
        colorCatalog={formColorOptions}
        onSaved={(saved, isEdit) => {
          if (isEdit) {
            setMaterials((prev) =>
              prev.map((x) => (x._id === saved._id ? saved : x))
            );
          } else {
            setMaterials((prev) => [saved, ...prev]);
          }
        }}
      />

      <StockAdjustDialog
        key={`${adjustTarget?._id ?? "adj"}-${adjustKey}`}
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null);
        }}
        material={adjustTarget}
        onAdjusted={() => refreshMaterials()}
      />
    </div>
  );
}
