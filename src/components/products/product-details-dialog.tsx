"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Edit3,
  History,
  Layers,
  Package,
  Shirt,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import {
  resolveNamedOptionLabel,
  type NamedCodeOption,
} from "@/lib/domain/settings-defaults";
import type { UserRole } from "@/types/next-auth";
import type { HydratedProductDTO } from "@/services/product.service";

interface MovementRowDTO {
  _id: string;
  skuLabel: string;
  color?: string;
  size?: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  referenceNumber?: string;
  notes?: string;
  createdByName?: string;
  createdAt: string;
}

interface ProductDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: HydratedProductDTO | null;
  userRole: UserRole;
  sleeveTypes?: NamedCodeOption[];
  fitTypes?: NamedCodeOption[];
  onEdit?: (product: HydratedProductDTO) => void;
}

export function ProductDetailsDialog({
  open,
  onOpenChange,
  product,
  userRole,
  sleeveTypes,
  fitTypes,
  onEdit,
}: ProductDetailsDialogProps) {
  const canViewCost = hasPermission(userRole, "products:cost");
  const canManage = hasPermission(userRole, "products:manage");
  const canViewInventory = hasPermission(userRole, "inventory:view");

  const [selectedColor, setSelectedColor] = useState("ALL");
  const [movementState, setMovementState] = useState<{
    productId: string;
    items: MovementRowDTO[];
  }>({ productId: "", items: [] });

  useEffect(() => {
    if (!open || !product || !canViewInventory) return;
    const controller = new AbortController();
    fetch(`/api/stock-movements?productStyleId=${product._id}&limit=12`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted) {
          setMovementState({
            productId: product._id,
            items: Array.isArray(data.movements) ? data.movements : [],
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMovementState({ productId: product._id, items: [] });
        }
      });

    return () => controller.abort();
  }, [open, product, canViewInventory]);

  const filteredVariants = useMemo(() => {
    if (!product) return [];
    if (selectedColor === "ALL") return product.variants;
    return product.variants.filter((v) => v.color === selectedColor);
  }, [product, selectedColor]);

  if (!product) return null;

  const loadingMovements =
    open && canViewInventory && movementState.productId !== product._id;
  const movements =
    movementState.productId === product._id ? movementState.items : [];

  const wholesaleRates = product.variants.map((v) => v.wholesaleRatePaise);
  const minWholesale =
    wholesaleRates.length > 0 ? Math.min(...wholesaleRates) : 0;
  const maxWholesale =
    wholesaleRates.length > 0 ? Math.max(...wholesaleRates) : 0;

  const costRates = canViewCost
    ? product.variants
        .map((v) => v.costPricePaise)
        .filter((c): c is number => typeof c === "number")
    : [];
  const minCost = costRates.length > 0 ? Math.min(...costRates) : 0;
  const maxCost = costRates.length > 0 ? Math.max(...costRates) : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelectedColor("ALL");
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <Badge variant="default" className="font-mono">
              {product.styleCode}
            </Badge>
            <StatusBadge status={product.status} />
            <Badge variant="outline">{product.fabricType}</Badge>
            <Badge variant="secondary">{product.category}</Badge>
          </div>
          <DialogTitle className="mt-1">{product.name}</DialogTitle>
          <DialogDescription>
            {product.fabricDescription ||
              `${resolveNamedOptionLabel(product.sleeveType, sleeveTypes)} • ${resolveNamedOptionLabel(product.fitType, fitTypes)} • HSN ${product.hsnCode} • GST ${product.gstRate}%`}
          </DialogDescription>
        </DialogHeader>

        {/* Hero Summary */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <div className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg border border-[#E4ECF2] bg-white">
              {product.referenceImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.referenceImageUrl}
                  alt={product.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Shirt className="h-10 w-10 text-[#69B6E6]" />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:col-span-9 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                Total Stock
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[#243447]">
                {formatNumber(product.totalStockPieces)} pcs
              </p>
              <p className="text-[11px] text-[#718096]">
                {product.variants.length} SKUs
              </p>
            </div>
            <div className="rounded-lg border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                Complete Sets
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[#2787C9]">
                {formatNumber(product.availableCompleteSets)}
              </p>
              <p className="text-[11px] text-[#718096]">
                {product.sizeSets.length} set config
                {product.sizeSets.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="rounded-lg border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                Wholesale Rate
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                {minWholesale === maxWholesale
                  ? formatPaiseINR(minWholesale, false)
                  : `${formatPaiseINR(minWholesale, false)}–${formatPaiseINR(maxWholesale, false)}`}
              </p>
              <p className="text-[11px] text-[#718096]">Per shirt</p>
            </div>
            {canViewCost ? (
              <div className="rounded-lg border border-[#E4ECF2] bg-white p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                  Mfg. Cost
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                  {minCost === maxCost
                    ? formatPaiseINR(minCost, false)
                    : `${formatPaiseINR(minCost, false)}–${formatPaiseINR(maxCost, false)}`}
                </p>
                <p className="text-[11px] text-[#229B70]">
                  Admin / Manager only
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-[#E4ECF2] bg-white p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                  Colours
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#243447]">
                  {product.colors.length}
                </p>
                <p className="truncate text-[11px] text-[#718096]">
                  {product.colors.join(", ")}
                </p>
              </div>
            )}
          </div>
        </div>

        <Tabs defaultValue="variants" className="w-full">
          <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
            <TabsTrigger value="variants" className="gap-1.5">
              <Package className="h-4 w-4" />
              Size-Wise Variants ({product.variants.length})
            </TabsTrigger>
            <TabsTrigger value="sets" className="gap-1.5">
              <Layers className="h-4 w-4" />
              Size Sets ({product.sizeSets.length})
            </TabsTrigger>
            {canViewInventory && (
              <TabsTrigger value="movements" className="gap-1.5">
                <History className="h-4 w-4" />
                Stock Ledger
              </TabsTrigger>
            )}
          </TabsList>

          {/* Variants Matrix */}
          <TabsContent value="variants" className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedColor("ALL")}
                className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold ${
                  selectedColor === "ALL"
                    ? "bg-[#2787C9] text-white"
                    : "border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#EAF5FC]"
                }`}
              >
                All Colours ({product.variants.length})
              </button>
              {product.colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedColor(c)}
                  className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold ${
                    selectedColor === c
                      ? "bg-[#2787C9] text-white"
                      : "border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#EAF5FC]"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="space-y-2 md:hidden">
              {filteredVariants.map((v) => (
                <div
                  key={v._id}
                  className="rounded-xl border border-[#E4ECF2] bg-white p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#1B679D]">
                      {v.sku}
                    </span>
                    <StatusBadge
                      status={
                        v.currentStock === 0
                          ? "OUT_OF_STOCK"
                          : v.currentStock <= v.minStockLevel
                            ? "LOW_STOCK"
                            : "IN_STOCK"
                      }
                    />
                  </div>
                  <p className="mt-1 text-[#718096]">
                    {v.color} · Size{" "}
                    <strong className="text-[#243447]">{v.size}</strong>
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#E4ECF2] pt-2">
                    <div>
                      <span className="block text-[10px] text-[#718096]">
                        Stock / Min
                      </span>
                      <span className="font-semibold tabular-nums">
                        {v.currentStock} / {v.minStockLevel}
                      </span>
                    </div>
                    {canViewCost && (
                      <div>
                        <span className="block text-[10px] text-[#718096]">
                          Unit Cost
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatPaiseINR(v.costPricePaise ?? 0)}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="block text-[10px] text-[#718096]">
                        Wholesale
                      </span>
                      <span className="font-semibold tabular-nums text-[#2787C9]">
                        {formatPaiseINR(v.wholesaleRatePaise)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-[#E4ECF2] md:block">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-left font-semibold uppercase tracking-wider text-[#718096]">
                    <th className="px-3 py-2.5">SKU</th>
                    <th className="px-3 py-2.5">Colour</th>
                    <th className="px-3 py-2.5">Size</th>
                    <th className="px-3 py-2.5 text-right">Stock</th>
                    <th className="px-3 py-2.5 text-right">Min</th>
                    {canViewCost && (
                      <th className="px-3 py-2.5 text-right">Unit Cost</th>
                    )}
                    <th className="px-3 py-2.5 text-right">Wholesale</th>
                    <th className="px-3 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF2] bg-white">
                  {filteredVariants.map((v) => (
                    <tr key={v._id}>
                      <td className="px-3 py-2.5 font-mono font-semibold text-[#1B679D]">
                        {v.sku}
                      </td>
                      <td className="px-3 py-2.5">{v.color}</td>
                      <td className="px-3 py-2.5 font-semibold">{v.size}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {v.currentStock}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                        {v.minStockLevel}
                      </td>
                      {canViewCost && (
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatPaiseINR(v.costPricePaise ?? 0)}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#243447]">
                        {formatPaiseINR(v.wholesaleRatePaise)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <StatusBadge
                          status={
                            v.currentStock === 0
                              ? "OUT_OF_STOCK"
                              : v.currentStock <= v.minStockLevel
                                ? "LOW_STOCK"
                                : "IN_STOCK"
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* Linked Size Sets */}
          <TabsContent value="sets" className="space-y-3">
            {product.sizeSets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E4ECF2] bg-[#F7FAFC] p-6 text-center text-sm text-[#718096]">
                No Size Sets created for this style yet.
              </div>
            ) : (
              <div className="space-y-3">
                {product.sizeSets.map((ss) => (
                  <div
                    key={ss._id}
                    className="rounded-xl border border-[#E4ECF2] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#243447]">
                            {ss.name}
                          </span>
                          <Badge variant="outline" className="font-mono">
                            {ss.code}
                          </Badge>
                          <Badge variant="default">{ss.color}</Badge>
                          <StatusBadge
                            status={ss.isActive ? "ACTIVE" : "INACTIVE"}
                          />
                        </div>
                        <p className="mt-1 text-xs text-[#718096]">
                          {ss.totalShirtsPerSet} shirts/set •{" "}
                          <strong className="text-[#229B70]">
                            {ss.availableCompleteSets} complete sets available
                          </strong>
                          {ss.limitingSize
                            ? ` (Limiting size: ${ss.limitingSize})`
                            : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold tabular-nums text-[#2787C9]">
                          {formatPaiseINR(ss.finalSetPricePaise)}
                        </p>
                        {ss.discountAmountPaise > 0 && (
                          <p className="text-[11px] tabular-nums text-[#718096]">
                            <span className="line-through">
                              {formatPaiseINR(ss.calculatedSetPricePaise)}
                            </span>{" "}
                            <span className="text-[#229B70]">
                              (-{formatPaiseINR(ss.discountAmountPaise)})
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {ss.items.map((it) => (
                        <div
                          key={it.productVariantId}
                          className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-[#1B679D]">
                            {it.size}
                          </span>{" "}
                          × {it.qty} @ {formatPaiseINR(it.wholesaleRatePaise, false)}{" "}
                          ={" "}
                          <span className="font-semibold tabular-nums">
                            {formatPaiseINR(it.lineTotalPaise, false)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <Button asChild variant="outline" size="sm">
                <Link href={`/size-sets?productId=${product._id}`}>
                  Manage Size Sets
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </TabsContent>

          {/* Recent Stock Ledger */}
          {canViewInventory && (
            <TabsContent value="movements" className="space-y-2">
              {loadingMovements ? (
                <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-6 text-center text-xs text-[#718096]">
                  Loading stock movement history...
                </div>
              ) : movements.length === 0 ? (
                <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-6 text-center text-xs text-[#718096]">
                  No stock movements recorded yet for this style.
                </div>
              ) : (
                <div className="space-y-2">
                  {movements.map((m) => (
                    <div
                      key={m._id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4ECF2] bg-white px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-[#243447]">
                            {m.skuLabel}
                          </span>
                          <Badge variant="secondary">
                            {m.movementType.replaceAll("_", " ")}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[#718096]">
                          {m.notes || m.referenceNumber || "Inventory movement"} •{" "}
                          {formatDateTime(m.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            m.quantityDelta >= 0
                              ? "text-[#229B70]"
                              : "text-[#D9534F]"
                          }`}
                        >
                          {m.quantityDelta >= 0
                            ? `+${m.quantityDelta}`
                            : m.quantityDelta}{" "}
                          pcs
                        </p>
                        <p className="text-[11px] text-[#718096]">
                          Bal: {m.balanceAfter}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter>
          {canManage && onEdit && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                onEdit(product);
              }}
            >
              <Edit3 className="h-4 w-4" />
              Edit Product
            </Button>
          )}
          <Button type="button" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
