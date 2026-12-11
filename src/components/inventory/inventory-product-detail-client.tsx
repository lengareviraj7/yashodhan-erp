"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BellRing,
  Boxes,
  History,
  IndianRupee,
  Layers,
  PackageX,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
} from "lucide-react";
import { formatDateTime, formatPaiseINR } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { StockAdjustmentDialog } from "@/components/inventory/stock-adjustment-dialog";
import { MinStockDialog } from "@/components/inventory/min-stock-dialog";
import { useToast } from "@/components/ui/toast";
import type {
  FinishedAdjustmentAction,
  FinishedMovementDTO,
  FinishedMovementSummaryDTO,
  InventoryProductDTO,
  InventoryVariantDTO,
} from "@/services/inventory.service";

interface InventoryProductDetailClientProps {
  initialProduct: InventoryProductDTO;
  initialMovements: FinishedMovementDTO[];
  initialMovementSummary: FinishedMovementSummaryDTO;
  canAdjust: boolean;
  canViewCost: boolean;
}

export function InventoryProductDetailClient({
  initialProduct,
  initialMovements,
  initialMovementSummary,
  canAdjust,
  canViewCost,
}: InventoryProductDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [product, setProduct] = useState<InventoryProductDTO>(initialProduct);
  const [movements, setMovements] =
    useState<FinishedMovementDTO[]>(initialMovements);
  const [movementSummary, setMovementSummary] =
    useState<FinishedMovementSummaryDTO>(initialMovementSummary);
  const [refreshing, setRefreshing] = useState(false);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustVariant, setAdjustVariant] =
    useState<InventoryVariantDTO | null>(null);
  const [adjustAction, setAdjustAction] =
    useState<FinishedAdjustmentAction>("INCREASE_SELLABLE");

  const [minDialogOpen, setMinDialogOpen] = useState(false);
  const [minVariant, setMinVariant] = useState<InventoryVariantDTO | null>(null);

  const reloadProduct = useCallback(
    async (fromAdjustment = false) => {
      setRefreshing(true);
      try {
        const res = await fetch(`/api/inventory/${product._id}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          toast({
            variant: "error",
            title: fromAdjustment
              ? "Stock saved, but the list failed to refresh. Please reload."
              : "Failed to refresh product inventory",
            description: "Please reload the page to see the latest stock.",
          });
          return;
        }
        const json = (await res.json()) as {
          product: InventoryProductDTO;
          movements: FinishedMovementDTO[];
          movementSummary: FinishedMovementSummaryDTO;
        };
        setProduct(json.product);
        setMovements(json.movements);
        setMovementSummary(json.movementSummary);
      } catch {
        toast({
          variant: "error",
          title: fromAdjustment
            ? "Stock saved, but the list failed to refresh. Please reload."
            : "Network error while refreshing product inventory",
          description: "Please reload the page to see the latest stock.",
        });
      } finally {
        setRefreshing(false);
      }
    },
    [product._id, toast]
  );

  function handleMutationSuccess() {
    router.refresh();
    void reloadProduct(true);
  }

  function openAdjustment(
    variant: InventoryVariantDTO | null,
    action: FinishedAdjustmentAction = "INCREASE_SELLABLE"
  ) {
    setAdjustVariant(variant);
    setAdjustAction(action);
    setAdjustOpen(true);
  }

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <Link
          href="/inventory"
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#1B679D] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Finished Goods Inventory
        </Link>
      </div>

      {/* Product Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E4ECF2] bg-white p-4 shadow-[0_1px_2px_rgba(36,52,71,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {product.styleCode}
            </Badge>
            <h1 className="text-xl font-bold text-[#243447]">{product.name}</h1>
            <StatusBadge status={product.status} />
          </div>
          <p className="text-xs text-[#718096]">
            {product.fabricType} • {product.category} • {product.colorsCount}{" "}
            colour(s)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void reloadProduct()}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          {canAdjust && (
            <Button
              size="sm"
              onClick={() => openAdjustment(null, "INCREASE_SELLABLE")}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Adjust Stock
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard
          title="Sellable Stock"
          value={`${product.totalSellablePieces} pcs`}
          subtitle={`${product.totalLoosePieces} loose pieces`}
          icon={Boxes}
          tone="sky"
        />
        <StatCard
          title="Complete Sets"
          value={product.totalCompleteSets}
          subtitle="Across all active colours"
          icon={Layers}
          tone="success"
        />
        {canViewCost && product.costValuationPaise !== undefined && (
          <StatCard
            title="Cost Valuation"
            value={formatPaiseINR(product.costValuationPaise)}
            subtitle="Manufacturing / purchase cost"
            icon={IndianRupee}
            tone="neutral"
          />
        )}
        <StatCard
          title="Wholesale Value"
          value={formatPaiseINR(product.wholesaleValuationPaise)}
          subtitle="Potential wholesale value"
          icon={IndianRupee}
          tone="sky"
        />
        <StatCard
          title="Defective Stock"
          value={`${product.totalDefectivePieces} pcs`}
          subtitle={`${product.lowStockCount + product.outOfStockCount} low/out sizes`}
          icon={PackageX}
          tone={product.totalDefectivePieces > 0 ? "danger" : "neutral"}
        />
      </div>

      {/* Colour-wise Sections */}
      <div className="space-y-4">
        {product.colorGroups.map((group) => (
          <SectionCard
            key={group.color}
            title={`${product.name} — ${group.color}`}
            description={`${group.totalSellablePieces} total pcs • ${group.completeSetsAvailable} complete sets • ${group.loosePieces} loose pcs${group.limitingSize ? ` (limiting size: ${group.limitingSize})` : ""}`}
            icon={Layers}
            action={
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {canViewCost && group.costValuationPaise !== undefined && (
                  <Badge variant="outline">
                    Cost: {formatPaiseINR(group.costValuationPaise)}
                  </Badge>
                )}
                <Badge variant="default">
                  Wholesale: {formatPaiseINR(group.wholesaleValuationPaise)}
                </Badge>
                {group.totalDefectivePieces > 0 && (
                  <Badge variant="danger">
                    {group.totalDefectivePieces} Defective
                  </Badge>
                )}
              </div>
            }
          >
            <div className="space-y-4">
              {/* Mobile Size Cards (< md) */}
              <div className="grid grid-cols-1 gap-2.5 md:hidden">
                {group.variants.map((v) => (
                  <div
                    key={v._id}
                    className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 min-w-8 items-center justify-center rounded bg-[#EAF5FC] px-2 text-xs font-bold text-[#1B679D]">
                          {v.size}
                        </span>
                        <span className="font-mono text-xs text-[#718096]">
                          {v.sku}
                        </span>
                      </div>
                      <StatusBadge status={v.stockStatus} />
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[#718096]">Sellable</p>
                        <p className="font-bold tabular-nums text-[#243447]">
                          {v.currentStock} pcs
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Loose / Min</p>
                        <p className="tabular-nums text-[#243447]">
                          {v.looseQty} / {v.minStockLevel}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Defective</p>
                        <p
                          className={`font-semibold tabular-nums ${
                            v.defectiveStock > 0
                              ? "text-[#D9534F]"
                              : "text-[#718096]"
                          }`}
                        >
                          {v.defectiveStock} pcs
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[#718096]">
                      {canViewCost && v.costPricePaise !== undefined && (
                        <span>
                          Cost: {formatPaiseINR(v.costPricePaise)}/pc
                        </span>
                      )}
                      <span>
                        Rate: {formatPaiseINR(v.wholesaleRatePaise)}/pc
                      </span>
                    </div>

                    {canAdjust && (
                      <div className="mt-2.5 flex gap-2 border-t border-[#E4ECF2] pt-2.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          onClick={() => openAdjustment(v, "INCREASE_SELLABLE")}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Adjust
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          onClick={() => {
                            setMinVariant(v);
                            setMinDialogOpen(true);
                          }}
                        >
                          <BellRing className="h-3.5 w-3.5" />
                          Min ({v.minStockLevel})
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Size Table (>= md) */}
              <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7FAFC] text-[#718096]">
                    <tr className="border-b border-[#E4ECF2]">
                      <th className="px-3 py-2 font-medium">Size</th>
                      <th className="px-3 py-2 font-medium">SKU</th>
                      <th className="px-3 py-2 font-medium text-right">
                        Sellable Stock
                      </th>
                      <th className="px-3 py-2 font-medium text-right">
                        Loose Stock
                      </th>
                      <th className="px-3 py-2 font-medium text-right">
                        Min Level
                      </th>
                      <th className="px-3 py-2 font-medium text-right">
                        Defective
                      </th>
                      {canViewCost && (
                        <th className="px-3 py-2 font-medium text-right">
                          Unit Cost / Valuation
                        </th>
                      )}
                      <th className="px-3 py-2 font-medium text-right">
                        Wholesale Rate / Value
                      </th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      {canAdjust && (
                        <th className="px-3 py-2 font-medium text-right">
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4ECF2]">
                    {group.variants.map((v) => (
                      <tr key={v._id} className="hover:bg-[#F7FAFC]/60">
                        <td className="px-3 py-2.5">
                          <span className="inline-flex min-w-8 items-center justify-center rounded bg-[#EAF5FC] px-2 py-0.5 font-bold text-[#1B679D]">
                            {v.size}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#718096]">
                          {v.sku}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#243447]">
                          {v.currentStock} pcs
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                          {v.looseQty} pcs
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                          {v.minStockLevel}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                            v.defectiveStock > 0
                              ? "text-[#D9534F]"
                              : "text-[#718096]"
                          }`}
                        >
                          {v.defectiveStock}
                        </td>
                        {canViewCost && (
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#243447]">
                            <div>{formatPaiseINR(v.costPricePaise ?? 0)}</div>
                            <div className="text-[11px] text-[#718096]">
                              {formatPaiseINR(v.costValuationPaise ?? 0)}
                            </div>
                          </td>
                        )}
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#1B679D]">
                          <div>{formatPaiseINR(v.wholesaleRatePaise)}</div>
                          <div className="text-[11px] text-[#718096]">
                            {formatPaiseINR(v.wholesaleValuationPaise)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={v.stockStatus} />
                        </td>
                        {canAdjust && (
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                  setMinVariant(v);
                                  setMinDialogOpen(true);
                                }}
                              >
                                Min
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2.5 text-xs"
                                onClick={() =>
                                  openAdjustment(v, "INCREASE_SELLABLE")
                                }
                              >
                                Adjust
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Complete Set Availability Calculator per SizeSet */}
              {group.sizeSets.length > 0 && (
                <div className="space-y-3 rounded-xl border border-[#D6E6F2] bg-[#EAF5FC]/40 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1B679D]">
                    <Ruler className="h-4 w-4" />
                    <span>Size-Set Availability Calculation ({group.color})</span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {group.sizeSets.map((setInfo) => (
                      <div
                        key={setInfo._id}
                        className="min-w-0 overflow-hidden rounded-lg border border-[#D6E6F2] bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-[#243447]">
                              {setInfo.setName}
                            </span>
                            {setInfo.setCode ? (
                              <span className="ml-1.5 font-mono text-[11px] text-[#718096]">
                                ({setInfo.setCode})
                              </span>
                            ) : null}
                          </div>
                          <Badge variant="success" className="max-w-full whitespace-normal text-left tabular-nums">
                            {setInfo.availableCompleteSets} complete sets •{" "}
                            {setInfo.loosePieces} loose pcs
                          </Badge>
                        </div>

                        <div className="mt-2.5 w-full max-w-full overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead className="border-b border-[#E4ECF2] text-[#718096]">
                              <tr>
                                <th className="py-1 pr-2 font-medium">Size</th>
                                <th className="px-2 py-1 text-right font-medium">
                                  Stock
                                </th>
                                <th className="px-2 py-1 text-right font-medium">
                                  Req/Set
                                </th>
                                <th className="px-2 py-1 text-right font-medium">
                                  FLOOR
                                </th>
                                <th className="py-1 pl-2 text-right font-medium">
                                  Loose
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E4ECF2]">
                              {setInfo.sizeBreakdown.map((row) => (
                                <tr key={row.size}>
                                  <td className="py-1 pr-2 font-semibold text-[#243447]">
                                    {row.size}
                                  </td>
                                  <td className="px-2 py-1 text-right tabular-nums">
                                    {row.currentStock}
                                  </td>
                                  <td className="px-2 py-1 text-right tabular-nums text-[#718096]">
                                    {row.requiredPerSet}
                                  </td>
                                  <td
                                    className={`px-2 py-1 text-right font-semibold tabular-nums ${
                                      row.setsPossibleForSize ===
                                      setInfo.availableCompleteSets
                                        ? "text-[#D99B32]"
                                        : "text-[#229B70]"
                                    }`}
                                  >
                                    {row.setsPossibleForSize}
                                  </td>
                                  <td className="py-1 pl-2 text-right tabular-nums text-[#718096]">
                                    {row.looseQty}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </SectionCard>
        ))}
      </div>

      {/* Movement Reconciliation & History */}
      <SectionCard
        title="Product Stock Movement History"
        description="Opening balance, production receipts, wholesale dispatches, returns, damaged items & manual adjustments."
        icon={History}
      >
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Opening</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#243447]">
              +{movementSummary.openingStockQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Production</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#229B70]">
              +{movementSummary.productionReceiptsQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Sales</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#D9534F]">
              -{movementSummary.salesOutQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Returns</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#2787C9]">
              +{movementSummary.salesReturnsQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Damaged</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#D99B32]">
              {movementSummary.damagedDefectiveQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs">
            <p className="text-[#718096]">Adj Net</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#243447]">
              {movementSummary.manualAdjustmentsNetQty >= 0 ? "+" : ""}
              {movementSummary.manualAdjustmentsNetQty}
            </p>
          </div>
          <div className="rounded-lg border border-[#D6E6F2] bg-[#EAF5FC] p-2.5 text-xs">
            <p className="text-[#1B679D]">Sellable</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#1B679D]">
              {movementSummary.currentSellableBalance} pcs
            </p>
          </div>
          <div className="rounded-lg border border-[#F3C6C5] bg-[#FDF2F2] p-2.5 text-xs">
            <p className="text-[#D9534F]">Defective</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#D9534F]">
              {movementSummary.currentDefectiveBalance} pcs
            </p>
          </div>
        </div>

        {movements.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" />}
            title="No movements logged yet"
            description="Stock movements for this product appear automatically when opening stock, production receipts, sales, or adjustments occur."
          />
        ) : (
          <>
            <div className="space-y-2.5 md:hidden">
              {movements.map((mv) => (
                <div
                  key={mv._id}
                  className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#243447]">
                        {mv.color} • Size {mv.size}
                      </p>
                      <p className="font-mono text-[11px] text-[#718096]">
                        {mv.skuLabel}
                      </p>
                    </div>
                    <span
                      className={`font-bold tabular-nums ${
                        mv.quantityDelta > 0
                          ? "text-[#229B70]"
                          : "text-[#D9534F]"
                      }`}
                    >
                      {mv.quantityDelta > 0 ? "+" : ""}
                      {mv.quantityDelta} pcs
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">{mv.movementLabel}</Badge>
                    <Badge
                      variant={
                        mv.stockBucket === "DEFECTIVE" ? "danger" : "secondary"
                      }
                    >
                      {mv.stockBucket}
                    </Badge>
                    <span className="text-[#718096]">
                      Bal: <strong>{mv.balanceAfter} pcs</strong>
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#718096]">
                    {mv.createdByName} • {formatDateTime(mv.createdAt)}
                  </p>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAFC] text-[#718096]">
                  <tr className="border-b border-[#E4ECF2]">
                    <th className="px-3 py-2 font-medium">Date & Time</th>
                    <th className="px-3 py-2 font-medium">Colour & Size</th>
                    <th className="px-3 py-2 font-medium">Movement Type</th>
                    <th className="px-3 py-2 font-medium text-right">Change</th>
                    <th className="px-3 py-2 font-medium text-right">
                      Balance
                    </th>
                    <th className="px-3 py-2 font-medium">Source / Notes</th>
                    <th className="px-3 py-2 font-medium">User</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF2]">
                  {movements.map((mv) => (
                    <tr key={mv._id} className="hover:bg-[#F7FAFC]/60">
                      <td className="whitespace-nowrap px-3 py-2 text-[#718096]">
                        {formatDateTime(mv.createdAt)}
                      </td>
                      <td className="px-3 py-2">
                        <span className="text-[#243447]">
                          {mv.color} • <strong>{mv.size}</strong>
                        </span>
                        <span className="ml-1.5 font-mono text-[11px] text-[#718096]">
                          ({mv.skuLabel})
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline">{mv.movementLabel}</Badge>
                          {mv.stockBucket === "DEFECTIVE" && (
                            <Badge variant="danger">DEFECTIVE</Badge>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-bold tabular-nums ${
                          mv.quantityDelta > 0
                            ? "text-[#229B70]"
                            : "text-[#D9534F]"
                        }`}
                      >
                        {mv.quantityDelta > 0 ? "+" : ""}
                        {mv.quantityDelta} pcs
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#243447]">
                        {mv.balanceAfter} pcs
                      </td>
                      <td className="px-3 py-2">
                        {mv.referenceHref ? (
                          <Link
                            href={mv.referenceHref}
                            className="font-semibold text-[#1B679D] hover:underline"
                          >
                            {mv.referenceNumber || mv.referenceType}
                          </Link>
                        ) : (
                          <span className="font-medium text-[#243447]">
                            {mv.referenceNumber || mv.referenceType}
                          </span>
                        )}
                        {mv.notes && (
                          <p className="max-w-xs truncate text-[11px] text-[#718096]">
                            {mv.notes}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[#718096]">
                        {mv.createdByName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SectionCard>

      <StockAdjustmentDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        products={[product]}
        preselectedVariant={adjustVariant}
        preselectedAction={adjustAction}
        onSuccess={handleMutationSuccess}
      />

      <MinStockDialog
        open={minDialogOpen}
        onOpenChange={setMinDialogOpen}
        variant={minVariant}
        onSuccess={handleMutationSuccess}
      />
    </div>
  );
}
