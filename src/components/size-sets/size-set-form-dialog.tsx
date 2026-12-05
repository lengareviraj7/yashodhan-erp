"use client";

import React, { useMemo, useState } from "react";
import { Calculator, Check, Layers, Minus, PackageCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatPaiseINR, paiseToRupees, rupeesToPaise } from "@/lib/format";
import {
  calculateAvailableCompleteSets,
  calculateSizeSetPricingPaise,
  suggestShortColorCode,
} from "@/lib/domain/product-pricing";
import type { HydratedProductDTO } from "@/services/product.service";
import type { StandaloneSizeSetDTO } from "@/services/size-set.service";
import type { SizeSetDiscountType } from "@/models/SizeSet";

interface SizeSetFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: HydratedProductDTO[];
  editingSet: StandaloneSizeSetDTO | null;
  initialProductId?: string;
  onSaved: (
    sizeSet: StandaloneSizeSetDTO,
    isEdit: boolean,
    allCreated?: StandaloneSizeSetDTO[]
  ) => void;
}

function suggestSetCode(styleCode: string, color: string, setName: string): string {
  const cleanStyle = styleCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, "") || "STYLE";
  const colorAbbr = suggestShortColorCode(color);
  const nameToken = setName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 5);
  return `${cleanStyle}-${colorAbbr}-${nameToken || "SET"}`.slice(0, 38);
}

function pickInitialProduct(
  products: HydratedProductDTO[],
  editingSet: StandaloneSizeSetDTO | null,
  initialProductId?: string
): HydratedProductDTO | undefined {
  if (editingSet) {
    return (
      products.find((p) => p._id === editingSet.productStyleId) ?? products[0]
    );
  }
  if (initialProductId) {
    const matched = products.find((p) => p._id === initialProductId);
    if (matched) return matched;
  }
  return products.find((p) => p.status === "ACTIVE") ?? products[0];
}

function buildInitialQtyBySize(
  product: HydratedProductDTO | undefined,
  color: string,
  editingSet: StandaloneSizeSetDTO | null
): Record<string, number> {
  const result: Record<string, number> = {};
  if (!product) return result;

  const variants = product.variants.filter(
    (v) => v.color.toLowerCase() === color.toLowerCase() && v.isActive
  );

  if (editingSet) {
    const existingMap = new Map(
      editingSet.items.map((it) => [it.size.toUpperCase(), it.qty])
    );
    for (const v of variants) {
      result[v.size] = existingMap.get(v.size.toUpperCase()) ?? 0;
    }
    return result;
  }

  for (const v of variants) {
    result[v.size] = 1;
  }
  return result;
}

export function SizeSetFormDialog({
  open,
  onOpenChange,
  products,
  editingSet,
  initialProductId,
  onSaved,
}: SizeSetFormDialogProps) {
  const { toast } = useToast();
  const isEditing = Boolean(editingSet);

  const selectableProducts = useMemo(() => {
    return products.filter(
      (p) =>
        p.status !== "ARCHIVED" ||
        (editingSet && p._id === editingSet.productStyleId)
    );
  }, [products, editingSet]);

  const initialProduct = pickInitialProduct(
    selectableProducts,
    editingSet,
    initialProductId
  );
  const initialColor =
    editingSet?.color ??
    initialProduct?.colors[0] ??
    initialProduct?.variants[0]?.color ??
    "";

  const [productStyleId, setProductStyleId] = useState<string>(
    initialProduct?._id ?? ""
  );
  const [selectedColors, setSelectedColors] = useState<string[]>(() =>
    initialColor ? [initialColor] : []
  );
  const color = selectedColors[0] ?? "";
  const [setName, setSetName] = useState<string>(
    editingSet?.name ?? "Standard Set"
  );
  const [setCode, setSetCode] = useState<string>(
    editingSet?.code ??
      (initialProduct && initialColor
        ? suggestSetCode(initialProduct.styleCode, initialColor, "Standard Set")
        : "")
  );
  const [codeCustom, setCodeCustom] = useState<boolean>(Boolean(editingSet));
  const [qtyBySize, setQtyBySize] = useState<Record<string, number>>(() =>
    buildInitialQtyBySize(initialProduct, initialColor, editingSet)
  );
  const [discountType, setDiscountType] = useState<SizeSetDiscountType>(
    editingSet?.discountType ?? "NONE"
  );
  const [discountInput, setDiscountInput] = useState<string>(() => {
    if (!editingSet || editingSet.discountType === "NONE") return "0";
    if (editingSet.discountType === "FIXED") {
      return String(paiseToRupees(editingSet.discountPaise));
    }
    return String(Number((editingSet.discountPercentBps / 100).toFixed(2)));
  });
  const [isDefault, setIsDefault] = useState<boolean>(
    editingSet?.isDefault ?? true
  );
  const [isActive, setIsActive] = useState<boolean>(
    editingSet?.isActive ?? true
  );
  const [saving, setSaving] = useState(false);

  const selectedProduct = useMemo(
    () => selectableProducts.find((p) => p._id === productStyleId),
    [selectableProducts, productStyleId]
  );

  const availableColors = useMemo(() => {
    if (!selectedProduct) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const v of selectedProduct.variants) {
      if (!v.isActive) continue;
      if (!seen.has(v.color.toLowerCase())) {
        seen.add(v.color.toLowerCase());
        list.push(v.color);
      }
    }
    return list;
  }, [selectedProduct]);

  const activeColorVariants = useMemo(() => {
    if (!selectedProduct || selectedColors.length === 0) return [];
    const selectedSet = new Set(selectedColors.map((c) => c.toLowerCase()));
    if (selectedColors.length === 1) {
      return selectedProduct.variants.filter(
        (v) => v.isActive && v.color.toLowerCase() === color.toLowerCase()
      );
    }
    // In multi-colour create mode, collect representative variants across selected colours (prefer primary colour)
    const bySize = new Map<string, (typeof selectedProduct.variants)[number]>();
    for (const v of selectedProduct.variants) {
      if (!v.isActive || !selectedSet.has(v.color.toLowerCase())) continue;
      const sizeKey = v.size.toUpperCase();
      if (!bySize.has(sizeKey) || v.color.toLowerCase() === color.toLowerCase()) {
        bySize.set(sizeKey, v);
      }
    }
    return Array.from(bySize.values());
  }, [selectedProduct, selectedColors, color]);

  function handleProductChange(nextProductId: string) {
    setProductStyleId(nextProductId);
    const nextProd = selectableProducts.find((p) => p._id === nextProductId);
    const firstActiveColor =
      nextProd?.variants.find((v) => v.isActive)?.color ??
      nextProd?.colors[0] ??
      "";
    setSelectedColors(firstActiveColor ? [firstActiveColor] : []);
    setQtyBySize(buildInitialQtyBySize(nextProd, firstActiveColor, null));
    if (!codeCustom && nextProd && firstActiveColor) {
      setSetCode(suggestSetCode(nextProd.styleCode, firstActiveColor, setName));
    }
  }

  function handleColorChange(nextColor: string) {
    setSelectedColors(nextColor ? [nextColor] : []);
    if (
      editingSet &&
      selectedProduct?._id === editingSet.productStyleId &&
      nextColor.toLowerCase() === editingSet.color.toLowerCase()
    ) {
      setQtyBySize(buildInitialQtyBySize(selectedProduct, nextColor, editingSet));
    } else {
      setQtyBySize(buildInitialQtyBySize(selectedProduct, nextColor, null));
    }
    if (!codeCustom && selectedProduct) {
      setSetCode(suggestSetCode(selectedProduct.styleCode, nextColor, setName));
    }
  }

  function toggleCreateColor(targetColor: string) {
    const exists = selectedColors.some(
      (c) => c.toLowerCase() === targetColor.toLowerCase()
    );
    let nextColors: string[];
    if (exists) {
      if (selectedColors.length === 1) return;
      nextColors = selectedColors.filter(
        (c) => c.toLowerCase() !== targetColor.toLowerCase()
      );
    } else {
      nextColors = [...selectedColors, targetColor];
    }
    setSelectedColors(nextColors);

    // Ensure qtyBySize has entries for any newly exposed sizes
    if (selectedProduct) {
      const nextSet = new Set(nextColors.map((c) => c.toLowerCase()));
      setQtyBySize((prev) => {
        const next = { ...prev };
        for (const v of selectedProduct.variants) {
          if (v.isActive && nextSet.has(v.color.toLowerCase())) {
            if (next[v.size] === undefined) {
              next[v.size] = 1;
            }
          }
        }
        return next;
      });
      if (!codeCustom && nextColors[0]) {
        setSetCode(
          nextColors.length > 1
            ? `${selectedProduct.styleCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, "") || "STYLE"}-${setName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 6) || "SET"}`
            : suggestSetCode(selectedProduct.styleCode, nextColors[0], setName)
        );
      }
    }
  }

  function selectAllCreateColors() {
    if (!selectedProduct || availableColors.length === 0) return;
    setSelectedColors(availableColors);
    setQtyBySize((prev) => {
      const next = { ...prev };
      for (const v of selectedProduct.variants) {
        if (v.isActive && next[v.size] === undefined) {
          next[v.size] = 1;
        }
      }
      return next;
    });
    if (!codeCustom) {
      setSetCode(
        availableColors.length > 1
          ? `${selectedProduct.styleCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, "") || "STYLE"}-${setName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 6) || "SET"}`
          : suggestSetCode(selectedProduct.styleCode, availableColors[0], setName)
      );
    }
  }

  function handleSetNameChange(nextName: string) {
    setSetName(nextName);
    if (!codeCustom && selectedProduct && color) {
      setSetCode(
        !isEditing && selectedColors.length > 1
          ? `${selectedProduct.styleCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, "") || "STYLE"}-${nextName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 6) || "SET"}`
          : suggestSetCode(selectedProduct.styleCode, color, nextName)
      );
    }
  }

  function setSizeQty(size: string, nextQty: number) {
    const clean = Math.max(0, Math.min(100, Math.trunc(nextQty) || 0));
    setQtyBySize((prev) => ({
      ...prev,
      [size]: clean,
    }));
  }

  function applyQuickRatio(mode: "ONE_EACH" | "MIDDLE_HEAVY" | "ZERO_ALL") {
    const next: Record<string, number> = {};
    for (const v of activeColorVariants) {
      if (mode === "ZERO_ALL") {
        next[v.size] = 0;
      } else if (mode === "ONE_EACH") {
        next[v.size] = 1;
      } else {
        next[v.size] = v.size === "M" || v.size === "L" ? 2 : 1;
      }
    }
    setQtyBySize(next);
  }

  const includedItems = useMemo(() => {
    return activeColorVariants
      .map((v) => ({
        variant: v,
        qty: Math.max(0, Math.trunc(qtyBySize[v.size] ?? 0)),
      }))
      .filter((entry) => entry.qty > 0);
  }, [activeColorVariants, qtyBySize]);

  const totalShirtsPerSet = useMemo(
    () => includedItems.reduce((sum, entry) => sum + entry.qty, 0),
    [includedItems]
  );

  const parsedDiscountNum = Number(discountInput || 0);
  const validDiscountNum = Number.isFinite(parsedDiscountNum)
    ? Math.max(0, parsedDiscountNum)
    : 0;

  const livePricing = useMemo(() => {
    const itemsForCalc = includedItems.map((entry) => ({
      wholesaleRatePaise: entry.variant.wholesaleRatePaise,
      qty: entry.qty,
    }));

    return calculateSizeSetPricingPaise({
      items: itemsForCalc,
      discountType,
      discountPaise:
        discountType === "FIXED" ? rupeesToPaise(validDiscountNum) : 0,
      discountPercentBps:
        discountType === "PERCENT"
          ? Math.min(10000, Math.round(validDiscountNum * 100))
          : 0,
    });
  }, [includedItems, discountType, validDiscountNum]);

  const liveAvailability = useMemo(
    () =>
      calculateAvailableCompleteSets(
        includedItems.map((entry) => ({
          size: entry.variant.size,
          qty: entry.qty,
          currentStock: entry.variant.currentStock,
          isVariantActive: entry.variant.isActive,
        }))
      ),
    [includedItems]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!productStyleId || !color) {
      toast({
        title: "Select a product and colour",
        variant: "error",
      });
      return;
    }
    if (!setName.trim() || !setCode.trim()) {
      toast({
        title: "Set name and code are required",
        variant: "error",
      });
      return;
    }
    if (includedItems.length === 0 || totalShirtsPerSet < 1) {
      toast({
        title: "Include at least one size with quantity ≥ 1",
        variant: "error",
      });
      return;
    }
    if (
      discountType === "FIXED" &&
      rupeesToPaise(validDiscountNum) > livePricing.calculatedSetPricePaise
    ) {
      toast({
        title: "Invalid discount",
        description: "Fixed discount cannot exceed calculated set price.",
        variant: "error",
      });
      return;
    }
    if (discountType === "PERCENT" && validDiscountNum > 100) {
      toast({
        title: "Invalid discount",
        description: "Percentage discount cannot exceed 100%.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        productStyleId,
        ...(isEditing || selectedColors.length <= 1
          ? { color }
          : { colors: selectedColors }),
        name: setName.trim(),
        code: setCode.trim().toUpperCase(),
        items: includedItems.map((entry) => ({
          size: entry.variant.size,
          qty: entry.qty,
        })),
        discountType,
        discountValue: discountType === "NONE" ? 0 : validDiscountNum,
        isDefault,
        isActive,
      };

      const url = editingSet
        ? `/api/size-sets/${editingSet._id}`
        : "/api/size-sets";
      const method = editingSet ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not save Size Set",
          description: data.error || "Please verify size quantities and pricing.",
          variant: "error",
        });
        return;
      }

      const createdList: StandaloneSizeSetDTO[] = Array.isArray(data.sizeSets)
        ? data.sizeSets
        : [data.sizeSet];
      onSaved(data.sizeSet, isEditing, createdList);
      onOpenChange(false);
      toast({
        title: isEditing
          ? "Size Set updated"
          : createdList.length > 1
            ? `${createdList.length} Colour Size Sets created`
            : "Size Set created",
        description:
          createdList.length > 1
            ? `${setName.trim()} created for ${createdList.map((s) => s.color).join(", ")}.`
            : `${data.sizeSet.name} (${data.sizeSet.totalShirtsPerSet} shirts — ${formatPaiseINR(data.sizeSet.finalSetPricePaise)}).`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#2787C9]" />
            {isEditing
              ? `Edit Size Set — ${editingSet?.name}`
              : "Create New Size Set"}
          </DialogTitle>
          <DialogDescription>
            Connect a size assortment to a product and colour. Set prices recalculate automatically whenever variant wholesale rates change.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Product, Colour, Name, Code */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ss-product">Product Style *</Label>
              <NativeSelect
                id="ss-product"
                value={productStyleId}
                onChange={(e) => handleProductChange(e.target.value)}
                required
              >
                {selectableProducts.length === 0 ? (
                  <option value="">No active products available</option>
                ) : (
                  selectableProducts.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.styleCode} — {p.name} ({p.fabricType})
                    </option>
                  ))
                )}
              </NativeSelect>
            </div>

            {isEditing ? (
              <div className="space-y-1.5">
                <Label htmlFor="ss-color">Colour *</Label>
                <NativeSelect
                  id="ss-color"
                  value={color}
                  onChange={(e) => handleColorChange(e.target.value)}
                  required
                >
                  {availableColors.length === 0 ? (
                    <option value="">No active colours</option>
                  ) : (
                    availableColors.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))
                  )}
                </NativeSelect>
              </div>
            ) : (
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>
                    Colours * ({selectedColors.length} selected)
                  </Label>
                  {availableColors.length > 1 && (
                    <div className="flex items-center gap-2">
                      {selectedColors.length < availableColors.length && (
                        <button
                          type="button"
                          onClick={selectAllCreateColors}
                          className="cursor-pointer rounded-md border border-[#BFE0F5] bg-[#EAF5FC] px-2 py-0.5 text-[11px] font-semibold text-[#1B679D] hover:bg-[#D7ECFA]"
                        >
                          Select All ({availableColors.length})
                        </button>
                      )}
                      {selectedColors.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleColorChange(selectedColors[0] ?? availableColors[0])
                          }
                          className="cursor-pointer rounded-md border border-[#E4ECF2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#718096] hover:bg-[#F7FAFC]"
                        >
                          Reset (1)
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {availableColors.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E4ECF2] bg-[#F7FAFC] px-3 py-2 text-xs text-[#718096]">
                    No active colours
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {availableColors.map((c) => {
                      const isSelected = selectedColors.some(
                        (sc) => sc.toLowerCase() === c.toLowerCase()
                      );
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => toggleCreateColor(c)}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            isSelected
                              ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                              : "border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC]"
                          }`}
                        >
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              isSelected
                                ? "border-[#2787C9] bg-[#2787C9] text-white"
                                : "border-[#CBD8E3] bg-white text-transparent"
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                          {c}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ss-name">Size Set Name *</Label>
              <Input
                id="ss-name"
                placeholder="e.g. Standard 5-Pc / Fast-Moving Ratio"
                value={setName}
                onChange={(e) => handleSetNameChange(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ss-code">Set Code *</Label>
              <Input
                id="ss-code"
                placeholder="e.g. LN001-BLK-STD5"
                className="font-mono uppercase"
                value={setCode}
                onChange={(e) => {
                  setCodeCustom(true);
                  setSetCode(e.target.value.toUpperCase());
                }}
                required
              />
            </div>
          </div>

          {/* 2. Configurable Size Quantities */}
          <div className="space-y-3 rounded-xl border border-[#69B6E6]/45 bg-[#EAF5FC]/35 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#243447]">
                  Set Composition — {selectedProduct?.styleCode || "Style"} (
                  {!isEditing && selectedColors.length > 1
                    ? `${selectedColors.length} colours`
                    : color || "Colour"}
                  )
                </h3>
                <p className="text-xs text-[#718096]">
                  Set quantity per size (leave 0 to exclude a size from this pack).
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyQuickRatio("ONE_EACH")}
                >
                  1 Pc Each
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyQuickRatio("MIDDLE_HEAVY")}
                >
                  1-2-2-1 Ratio
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => applyQuickRatio("ZERO_ALL")}
                >
                  Reset 0
                </Button>
              </div>
            </div>

            {activeColorVariants.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E4ECF2] bg-white p-4 text-center text-xs text-[#718096]">
                No active size variants found for this product and colour.
              </div>
            ) : (
              <div className="space-y-2">
                {activeColorVariants.map((variant) => {
                  const qty = Math.max(0, Math.trunc(qtyBySize[variant.size] ?? 0));
                  const lineTotalPaise = variant.wholesaleRatePaise * qty;
                  return (
                    <div
                      key={variant._id}
                      className={`flex flex-col gap-2 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        qty > 0
                          ? "border-[#69B6E6] bg-white"
                          : "border-[#E4ECF2] bg-[#F7FAFC] opacity-80"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="default" className="font-mono">
                            {variant.size}
                          </Badge>
                          <span className="font-mono text-xs text-[#718096]">
                            {variant.sku}
                          </span>
                          <span className="text-xs font-medium text-[#229B70]">
                            Stock: {variant.currentStock} pcs
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#718096]">
                          Wholesale Rate:{" "}
                          <strong className="text-[#243447] tabular-nums">
                            {formatPaiseINR(variant.wholesaleRatePaise)}
                          </strong>{" "}
                          / shirt
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            onClick={() => setSizeQty(variant.size, qty - 1)}
                            aria-label={`Decrease ${variant.size} quantity`}
                          >
                            <Minus className="h-4 w-4" />
                          </Button>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`Quantity for size ${variant.size}`}
                            className="h-11 w-16 text-center font-semibold tabular-nums sm:h-10"
                            value={qty}
                            onChange={(e) =>
                              setSizeQty(
                                variant.size,
                                parseInt(e.target.value || "0", 10) || 0
                              )
                            }
                          />
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            onClick={() => setSizeQty(variant.size, qty + 1)}
                            aria-label={`Increase ${variant.size} quantity`}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="w-24 text-right">
                          <span className="block text-[10px] uppercase text-[#718096]">
                            Subtotal
                          </span>
                          <span className="text-sm font-bold tabular-nums text-[#243447]">
                            {formatPaiseINR(lineTotalPaise)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Optional Set-Level Discount & Flags */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E4ECF2] bg-white p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ss-discount-type">Set-Level Discount (Optional)</Label>
              <NativeSelect
                id="ss-discount-type"
                value={discountType}
                onChange={(e) => {
                  const next = e.target.value as SizeSetDiscountType;
                  setDiscountType(next);
                  if (next === "NONE") setDiscountInput("0");
                }}
              >
                <option value="NONE">No Set Discount</option>
                <option value="FIXED">Flat Discount (₹ off set)</option>
                <option value="PERCENT">Percentage Discount (%)</option>
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ss-discount-val">
                {discountType === "PERCENT"
                  ? "Discount Percentage (%)"
                  : "Discount Amount (₹)"}
              </Label>
              <Input
                id="ss-discount-val"
                type="number"
                min={0}
                max={discountType === "PERCENT" ? 100 : undefined}
                step={discountType === "PERCENT" ? "0.5" : "1"}
                disabled={discountType === "NONE"}
                value={discountType === "NONE" ? "0" : discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#243447]">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 accent-[#2787C9]"
              />
              Default Size Set for this Product & Colour
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#243447]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#2787C9]"
              />
              Active for Wholesale Billing
            </label>
          </div>

          {/* 4. Live Set Price Calculation Summary */}
          <div className="rounded-xl border border-[#2787C9]/30 bg-[#EAF5FC]/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-[#1B679D]">
                <Calculator className="h-4 w-4" />
                Live Set Price Calculation
              </span>
              <Badge variant="default" className="gap-1">
                <PackageCheck className="h-3.5 w-3.5" />
                {totalShirtsPerSet} shirt{totalShirtsPerSet === 1 ? "" : "s"} / set
              </Badge>
            </div>

            {includedItems.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {includedItems.map((entry) => (
                  <span
                    key={entry.variant._id}
                    className="rounded-md border border-[#E4ECF2] bg-white px-2.5 py-1 text-xs text-[#243447] tabular-nums"
                  >
                    <strong>{entry.variant.size}</strong>: {entry.qty} ×{" "}
                    {formatPaiseINR(entry.variant.wholesaleRatePaise, false)} ={" "}
                    <strong className="text-[#2787C9]">
                      {formatPaiseINR(
                        entry.variant.wholesaleRatePaise * entry.qty,
                        false
                      )}
                    </strong>
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 border-t border-[#69B6E6]/35 pt-3 sm:grid-cols-4">
              <div>
                <p className="text-[11px] font-medium uppercase text-[#718096]">
                  Calculated Set Price
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-[#243447]">
                  {formatPaiseINR(livePricing.calculatedSetPricePaise)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase text-[#718096]">
                  Set Discount
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-[#229B70]">
                  -{formatPaiseINR(livePricing.discountAmountPaise)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase text-[#1B679D]">
                  Final Set Price
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-[#2787C9]">
                  {formatPaiseINR(livePricing.finalSetPricePaise)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase text-[#718096]">
                  Complete Sets Ready
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-[#243447]">
                  {liveAvailability.availableCompleteSets}{" "}
                  <span className="text-xs font-normal text-[#718096]">
                    {liveAvailability.limitingSize
                      ? `(min: ${liveAvailability.limitingSize})`
                      : ""}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || selectableProducts.length === 0}
            >
              {saving
                ? "Saving..."
                : isEditing
                  ? "Save Size Set Changes"
                  : selectedColors.length > 1
                    ? `Create ${selectedColors.length} Colour Size Sets`
                    : "Create Size Set"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
