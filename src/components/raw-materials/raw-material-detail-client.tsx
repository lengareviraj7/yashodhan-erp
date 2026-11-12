"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  Edit3,
  History,
  Layers,
  Ruler,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveDataView,
  type DataColumn,
} from "@/components/shared/responsive-data-view";
import { RawMaterialFormDialog } from "@/components/raw-materials/raw-material-form-dialog";
import { StockAdjustDialog } from "@/components/raw-materials/stock-adjust-dialog";
import { formatDate, formatDateTime, formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type {
  HydratedRawMaterialDTO,
  RawMaterialMovementDTO,
  RawMaterialPurchaseHistoryDTO,
} from "@/services/raw-material.service";

interface RawMaterialDetailClientProps {
  userRole: UserRole;
  initialMaterial: HydratedRawMaterialDTO;
  initialMovements: RawMaterialMovementDTO[];
  initialPurchases: RawMaterialPurchaseHistoryDTO[];
}

function formatUnitShort(unit: string): string {
  if (unit === "METER") return "m";
  if (unit === "KG") return "kg";
  return "pcs";
}

function getMovementBadgeVariant(type: string) {
  switch (type) {
    case "PURCHASE_IN":
    case "OPENING_STOCK":
    case "ADJUSTMENT_IN":
      return "success" as const;
    case "JOB_ISSUE":
      return "default" as const;
    case "ADJUSTMENT_OUT":
      return "danger" as const;
    default:
      return "secondary" as const;
  }
}

export function RawMaterialDetailClient({
  userRole,
  initialMaterial,
  initialMovements,
  initialPurchases,
}: RawMaterialDetailClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "rawMaterials:manage");
  const canPurchase = hasPermission(userRole, "purchases:create");

  const [material, setMaterial] =
    useState<HydratedRawMaterialDTO>(initialMaterial);
  const [movements, setMovements] =
    useState<RawMaterialMovementDTO[]>(initialMovements);
  const [purchases, setPurchases] =
    useState<RawMaterialPurchaseHistoryDTO[]>(initialPurchases);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [movementTypeFilter, setMovementTypeFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustKey, setAdjustKey] = useState(0);

  const unitShort = formatUnitShort(material.unit);

  async function reloadDetail(
    nextFrom = fromDate,
    nextTo = toDate,
    nextType = movementTypeFilter
  ) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);
      if (nextType && nextType !== "ALL") qs.set("movementType", nextType);

      const res = await fetch(
        `/api/raw-materials/${material._id}?${qs.toString()}`
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Refresh failed",
          description: data.error || "Unable to load material history.",
          variant: "error",
        });
        return;
      }
      setMaterial(data.material);
      setMovements(data.movements || []);
      setPurchases(data.purchases || []);
    } finally {
      setLoading(false);
    }
  }

  const movementColumns: DataColumn<RawMaterialMovementDTO>[] = [
    {
      id: "date",
      header: "Date",
      cell: (mv) => (
        <span className="text-xs text-[#718096]">
          {formatDateTime(mv.createdAt)}
        </span>
      ),
    },
    {
      id: "type",
      header: "Movement",
      cell: (mv) => (
        <Badge variant={getMovementBadgeVariant(mv.movementType)}>
          {mv.movementType.replaceAll("_", " ")}
        </Badge>
      ),
    },
    {
      id: "ref",
      header: "Reference",
      cell: (mv) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#2787C9]">
            {mv.referenceNumber || "—"}
          </p>
          <p className="text-[11px] text-[#718096]">
            {mv.referenceType.replaceAll("_", " ")}
          </p>
        </div>
      ),
    },
    {
      id: "delta",
      header: `Qty (${unitShort})`,
      align: "right",
      cell: (mv) => (
        <span
          className={`font-semibold ${
            mv.quantityDelta >= 0 ? "text-[#229B70]" : "text-[#D9534F]"
          }`}
        >
          {mv.quantityDelta >= 0
            ? `+${formatNumber(mv.quantityDelta)}`
            : formatNumber(mv.quantityDelta)}{" "}
          {unitShort}
        </span>
      ),
    },
    {
      id: "balance",
      header: `Balance (${unitShort})`,
      align: "right",
      cellClassName: "font-semibold text-[#243447]",
      cell: (mv) => `${formatNumber(mv.balanceAfter)} ${unitShort}`,
    },
    {
      id: "cost",
      header: "Unit Cost",
      align: "right",
      cell: (mv) =>
        mv.unitCostPaise !== undefined
          ? `${formatPaiseINR(mv.unitCostPaise)}/${unitShort}`
          : "—",
    },
    {
      id: "notes",
      header: "Notes & Actor",
      cell: (mv) => (
        <div className="max-w-xs">
          <p className="truncate text-xs text-[#243447]">{mv.notes || "—"}</p>
          <p className="text-[11px] text-[#718096]">By {mv.createdByName}</p>
        </div>
      ),
    },
  ];

  const purchaseColumns: DataColumn<RawMaterialPurchaseHistoryDTO>[] = [
    {
      id: "purNo",
      header: "Purchase #",
      cell: (p) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#2787C9]">
            {p.purchaseNumber}
          </p>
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
        <span className="text-xs text-[#718096]">{formatDate(p.purchaseDate)}</span>
      ),
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: (p) => (
        <Link
          href={`/suppliers/${p.supplierId}`}
          className="font-medium text-[#243447] hover:text-[#2787C9] hover:underline"
        >
          {p.supplierName}
        </Link>
      ),
    },
    {
      id: "qty",
      header: `Qty (${unitShort})`,
      align: "right",
      cell: (p) => `${formatNumber(p.quantity)} ${unitShort}`,
    },
    {
      id: "rate",
      header: `Rate/${unitShort}`,
      align: "right",
      cell: (p) => formatPaiseINR(p.ratePerUnitPaise),
    },
    {
      id: "lineTotal",
      header: "Line Total (incl. GST)",
      align: "right",
      cellClassName: "font-semibold text-[#243447]",
      cell: (p) => formatPaiseINR(p.lineTotalPaise),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/raw-materials">
            <ArrowLeft className="h-4 w-4" />
            Back to Raw Materials
          </Link>
        </Button>
      </div>

      <PageHeader
        title={material.name}
        description={`${material.code} • ${material.fabricType || material.materialType}${
          material.color ? ` • Colour: ${material.color}` : ""
        }`}
        badge={
          <div className="flex items-center gap-1.5">
            <StatusBadge status={material.stockStatus} />
            {!material.isActive && <Badge variant="secondary">Inactive</Badge>}
          </div>
        }
        actions={
          <>
            {canPurchase && (
              <Button variant="outline" asChild>
                <Link href={`/purchases?new=1&rawMaterialId=${material._id}`}>
                  <ShoppingCart className="h-4 w-4" />
                  Record Purchase
                </Link>
              </Button>
            )}
            {canManage && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setAdjustKey((k) => k + 1);
                    setAdjustOpen(true);
                  }}
                >
                  <ArrowUpDown className="h-4 w-4" />
                  Adjust Stock
                </Button>
                <Button
                  onClick={() => {
                    setEditKey((k) => k + 1);
                    setEditOpen(true);
                  }}
                >
                  <Edit3 className="h-4 w-4" />
                  Edit Details
                </Button>
              </>
            )}
          </>
        }
      />

      <Card>
        <CardContent className="grid grid-cols-2 gap-3 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <p className="text-[#718096]">Fabric Code</p>
            <p className="mt-0.5 font-mono font-semibold text-[#243447]">
              {material.code}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">Colour</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {material.color || "—"}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">Measurement Unit</p>
            <p className="mt-0.5 font-medium text-[#243447]">{material.unit}</p>
          </div>
          <div>
            <p className="text-[#718096]">GSM / Width</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {material.gsm ? `${material.gsm} GSM` : "—"}
              {material.widthInches ? ` • ${material.widthInches}"` : ""}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">HSN / GST Slab</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {material.hsnCode} ({material.gstRate}%)
            </p>
          </div>
          <div>
            <p className="text-[#718096]">Min Reorder Level</p>
            <p className="mt-0.5 font-semibold text-[#243447]">
              {formatNumber(material.reorderLevel)} {unitShort}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          title="Available Stock"
          value={`${formatNumber(material.currentStock)} ${unitShort}`}
          subtitle={`Opening: ${formatNumber(material.openingStockQty)} ${unitShort}`}
          icon={Ruler}
          tone={material.stockStatus === "IN_STOCK" ? "sky" : "warning"}
        />
        <StatCard
          title="Inward / Issued"
          value={`+${formatNumber(material.totalInwardQty)} / -${formatNumber(material.totalIssuedQty)} ${unitShort}`}
          subtitle={`Adjustments: ${
            material.adjustmentsQty > 0
              ? `+${formatNumber(material.adjustmentsQty)}`
              : formatNumber(material.adjustmentsQty)
          } ${unitShort}`}
          icon={Layers}
          tone="neutral"
        />
        <StatCard
          title="Average Cost"
          value={`${formatPaiseINR(material.avgCostPerUnitPaise)}/${unitShort}`}
          subtitle={`Last Purchase: ${formatPaiseINR(material.lastPurchaseRatePaise)}/${unitShort}`}
          icon={History}
          tone="sky"
        />
        <StatCard
          title="Inventory Valuation"
          value={formatPaiseINR(material.valuationPaise)}
          subtitle="Available × Weighted Avg Cost"
          icon={Wallet}
          tone="success"
        />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
            Filter Ledger
          </div>
          <NativeSelect
            className="sm:w-44"
            value={movementTypeFilter}
            onChange={(e) => {
              const next = e.target.value;
              setMovementTypeFilter(next);
              void reloadDetail(fromDate, toDate, next);
            }}
          >
            <option value="ALL">All Movement Types</option>
            <option value="OPENING_STOCK">Opening Stock</option>
            <option value="PURCHASE_IN">Purchase Inward</option>
            <option value="JOB_ISSUE">Job-Work Issued</option>
            <option value="ADJUSTMENT_IN">Adjustment (+)</option>
            <option value="ADJUSTMENT_OUT">Adjustment (-)</option>
          </NativeSelect>
          <Input
            type="date"
            aria-label="Filter from date"
            className="sm:w-36"
            value={fromDate}
            onChange={(e) => {
              const val = e.target.value;
              setFromDate(val);
              void reloadDetail(val, toDate, movementTypeFilter);
            }}
          />
          <Input
            type="date"
            aria-label="Filter to date"
            className="sm:w-36"
            value={toDate}
            onChange={(e) => {
              const val = e.target.value;
              setToDate(val);
              void reloadDetail(fromDate, val, movementTypeFilter);
            }}
          />
          {(fromDate || toDate || movementTypeFilter !== "ALL") && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFromDate("");
                setToDate("");
                setMovementTypeFilter("ALL");
                void reloadDetail("", "", "ALL");
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue="movements">
        <TabsList>
          <TabsTrigger value="movements">
            Stock Movements ({movements.length})
          </TabsTrigger>
          <TabsTrigger value="purchases">
            Purchase Bills ({purchases.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="movements" className="mt-4">
          <ResponsiveDataView
            data={movements}
            columns={movementColumns}
            keyExtractor={(mv) => mv._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<History className="h-5 w-5" />}
                title="No stock movements found"
                description="Purchases, job-work fabric issues, and manual adjustments will appear here."
              />
            }
            renderMobileCard={(mv) => (
              <Card>
                <CardContent className="space-y-2.5 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant={getMovementBadgeVariant(mv.movementType)}>
                        {mv.movementType.replaceAll("_", " ")}
                      </Badge>
                      <p className="mt-1 font-mono font-semibold text-[#2787C9]">
                        {mv.referenceNumber || "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          mv.quantityDelta >= 0
                            ? "text-[#229B70]"
                            : "text-[#D9534F]"
                        }`}
                      >
                        {mv.quantityDelta >= 0
                          ? `+${formatNumber(mv.quantityDelta)}`
                          : formatNumber(mv.quantityDelta)}{" "}
                        {unitShort}
                      </p>
                      <p className="text-[#718096]">
                        Bal: {formatNumber(mv.balanceAfter)} {unitShort}
                      </p>
                    </div>
                  </div>
                  <p className="text-[#243447]">{mv.notes || "—"}</p>
                  <div className="flex items-center justify-between text-[#718096]">
                    <span>{formatDateTime(mv.createdAt)}</span>
                    <span>
                      {mv.unitCostPaise !== undefined
                        ? `${formatPaiseINR(mv.unitCostPaise)}/${unitShort}`
                        : ""}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        <TabsContent value="purchases" className="mt-4">
          <ResponsiveDataView
            data={purchases}
            columns={purchaseColumns}
            keyExtractor={(p) => `${p._id}-${p.quantity}-${p.lineTotalPaise}`}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" />}
                title="No purchase bills for this fabric yet"
                description="Record a fabric purchase to add inward stock and calculate weighted average cost."
              />
            }
            renderMobileCard={(p) => (
              <Card>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-[#2787C9]">
                        {p.purchaseNumber}
                      </p>
                      <Link
                        href={`/suppliers/${p.supplierId}`}
                        className="font-semibold text-[#243447] hover:underline"
                      >
                        {p.supplierName}
                      </Link>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#243447]">
                        {formatNumber(p.quantity)} {unitShort}
                      </p>
                      <p className="text-[#718096]">
                        @ {formatPaiseINR(p.ratePerUnitPaise)}/{unitShort}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E4ECF2] pt-2 text-[#718096]">
                    <span>{formatDate(p.purchaseDate)}</span>
                    <span className="font-semibold text-[#2787C9]">
                      Line Total: {formatPaiseINR(p.lineTotalPaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>
      </Tabs>

      <RawMaterialFormDialog
        key={`${material._id}-${editKey}`}
        open={editOpen}
        onOpenChange={setEditOpen}
        editingMaterial={material}
        onSaved={(updated) => setMaterial(updated)}
      />

      <StockAdjustDialog
        key={`${material._id}-adj-${adjustKey}`}
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        material={material}
        onAdjusted={() => reloadDetail()}
      />
    </div>
  );
}
