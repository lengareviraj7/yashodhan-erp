"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/shared/status-badge";
import { validateStockAdjustmentInput } from "@/lib/validation/phase2";
import type {
  FinishedAdjustmentAction,
  InventoryProductDTO,
  InventoryVariantDTO,
} from "@/services/inventory.service";

const ACTION_OPTIONS: Array<{
  value: FinishedAdjustmentAction;
  label: string;
  hint: string;
}> = [
  {
    value: "INCREASE_SELLABLE",
    label: "Add Sellable Stock (+)",
    hint: "Increase ready-for-sale pieces after physical count / inward correction.",
  },
  {
    value: "DECREASE_SELLABLE",
    label: "Reduce Sellable Stock (-)",
    hint: "Deduct missing, lost, or shrinkage pieces from sellable inventory.",
  },
  {
    value: "MARK_DAMAGED",
    label: "Mark Damaged (Move to Defective)",
    hint: "Transfer pieces out of sellable stock into isolated defective stock.",
  },
  {
    value: "RESTORE_DEFECTIVE",
    label: "Restore Defective to Sellable",
    hint: "Move repaired/inspected defective shirts back into sellable inventory.",
  },
  {
    value: "WRITE_OFF_DEFECTIVE",
    label: "Write Off / Scrap Defective",
    hint: "Permanently remove scrapped defective garments from defective inventory.",
  },
];

interface StockAdjustmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: InventoryProductDTO[];
  preselectedVariant?: InventoryVariantDTO | null;
  preselectedAction?: FinishedAdjustmentAction;
  onSuccess: () => void;
}

function StockAdjustmentForm({
  products,
  preselectedVariant,
  preselectedAction,
  onOpenChange,
  onSuccess,
}: {
  products: InventoryProductDTO[];
  preselectedVariant?: InventoryVariantDTO | null;
  preselectedAction?: FinishedAdjustmentAction;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}) {
  const { toast } = useToast();
  const initialProduct = preselectedVariant
    ? preselectedVariant.productStyleId
    : (products[0]?._id ?? "");
  const initialColor = preselectedVariant
    ? preselectedVariant.color
    : (products[0]?.colorGroups[0]?.color ?? "");
  const initialVariant = preselectedVariant
    ? preselectedVariant._id
    : (products[0]?.colorGroups[0]?.variants[0]?._id ?? "");

  const [selectedProductId, setSelectedProductId] = useState(initialProduct);
  const [selectedColor, setSelectedColor] = useState(initialColor);
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariant);
  const [adjustmentAction, setAdjustmentAction] =
    useState<FinishedAdjustmentAction>(preselectedAction ?? "INCREASE_SELLABLE");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [confirmAdjustment, setConfirmAdjustment] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activeProduct = useMemo(
    () => products.find((p) => p._id === selectedProductId) ?? null,
    [products, selectedProductId]
  );

  const activeColorGroup = useMemo(() => {
    if (!activeProduct) return null;
    return (
      activeProduct.colorGroups.find((g) => g.color === selectedColor) ??
      activeProduct.colorGroups[0] ??
      null
    );
  }, [activeProduct, selectedColor]);

  const activeVariant = useMemo(() => {
    if (!activeColorGroup) return null;
    return (
      activeColorGroup.variants.find((v) => v._id === selectedVariantId) ??
      activeColorGroup.variants[0] ??
      null
    );
  }, [activeColorGroup, selectedVariantId]);

  function handleProductChange(productId: string) {
    setSelectedProductId(productId);
    const prod = products.find((p) => p._id === productId);
    const firstColor = prod?.colorGroups[0];
    setSelectedColor(firstColor?.color ?? "");
    setSelectedVariantId(firstColor?.variants[0]?._id ?? "");
  }

  function handleColorChange(color: string) {
    setSelectedColor(color);
    const group = activeProduct?.colorGroups.find((g) => g.color === color);
    setSelectedVariantId(group?.variants[0]?._id ?? "");
  }

  const currentSellable = activeVariant?.currentStock ?? 0;
  const currentDefective = activeVariant?.defectiveStock ?? 0;

  const validation = useMemo(
    () =>
      validateStockAdjustmentInput({
        hasVariant: Boolean(activeVariant),
        adjustmentAction,
        quantityRaw: quantity,
        currentSellable,
        currentDefective,
        reason,
        confirmAdjustment,
      }),
    [
      activeVariant,
      adjustmentAction,
      quantity,
      currentSellable,
      currentDefective,
      reason,
      confirmAdjustment,
    ]
  );

  const parsedQty = validation.parsedQuantity;
  const nextSellable = validation.nextSellable;
  const nextDefective = validation.nextDefective;
  const wouldGoNegative = validation.wouldGoNegative;
  const isDefectiveSourceAction =
    adjustmentAction === "RESTORE_DEFECTIVE" ||
    adjustmentAction === "WRITE_OFF_DEFECTIVE";
  const actionMeta = ACTION_OPTIONS.find((a) => a.value === adjustmentAction);
  const nextStatus =
    nextSellable <= 0
      ? "OUT_OF_STOCK"
      : activeVariant && nextSellable <= activeVariant.minStockLevel
        ? "LOW_STOCK"
        : "IN_STOCK";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitAttempted(true);

    if (!validation.valid || !activeVariant) {
      toast({
        variant: "error",
        title: validation.firstErrorTitle || "Check adjustment details",
        description: validation.firstErrorDescription,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: activeVariant._id,
          adjustmentAction,
          quantity: parsedQty,
          reason: reason.trim(),
          confirmAdjustment: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Stock adjustment failed",
          description: data.error || "Unable to update inventory.",
        });
        return;
      }

      toast({
        variant: "success",
        title: "Stock adjustment recorded",
        description: `${activeVariant.sku}: Sellable ${data.variant.currentStock} pcs • Defective ${data.variant.defectiveStock} pcs`,
      });
      onOpenChange(false);
      onSuccess();
    } catch {
      toast({
        variant: "error",
        title: "Network error while adjusting stock",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="adj-product">Product Style *</Label>
          <NativeSelect
            id="adj-product"
            value={activeProduct?._id ?? ""}
            onChange={(e) => handleProductChange(e.target.value)}
            disabled={submitting}
          >
            {products.map((p) => (
              <option key={p._id} value={p._id}>
                {p.styleCode} — {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-color">Colour *</Label>
          <NativeSelect
            id="adj-color"
            value={activeColorGroup?.color ?? ""}
            onChange={(e) => handleColorChange(e.target.value)}
            disabled={submitting || !activeProduct}
          >
            {(activeProduct?.colorGroups ?? []).map((g) => (
              <option key={g.color} value={g.color}>
                {g.color} ({g.totalSellablePieces} pcs)
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-size">Size / SKU *</Label>
          <NativeSelect
            id="adj-size"
            value={activeVariant?._id ?? ""}
            onChange={(e) => setSelectedVariantId(e.target.value)}
            disabled={submitting || !activeColorGroup}
          >
            {(activeColorGroup?.variants ?? []).map((v) => (
              <option key={v._id} value={v._id}>
                {v.size} ({v.sku}) —{" "}
                {isDefectiveSourceAction
                  ? `Defective: ${v.defectiveStock} pcs`
                  : `Sellable: ${v.currentStock} pcs`}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {submitAttempted && validation.variantError && (
        <p className="text-xs font-medium text-[#D9534F]">
          {validation.variantError}
        </p>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="adj-action">Adjustment Type *</Label>
        <NativeSelect
          id="adj-action"
          value={adjustmentAction}
          onChange={(e) =>
            setAdjustmentAction(e.target.value as FinishedAdjustmentAction)
          }
          disabled={submitting}
        >
          {ACTION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </NativeSelect>
        {actionMeta && (
          <p className="text-xs text-[#718096]">{actionMeta.hint}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="adj-qty">Quantity (Pieces) *</Label>
        <Input
          id="adj-qty"
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          disabled={submitting}
          aria-invalid={Boolean(validation.quantityError)}
        />
        {validation.quantityError && (
          <p className="text-xs font-medium text-[#D9534F]">
            {validation.quantityError}
          </p>
        )}
      </div>

      {activeVariant && (
        <div
          className={`rounded-xl border p-3.5 ${
            wouldGoNegative
              ? "border-[#F3C6C5] bg-[#FDF2F2]"
              : "border-[#D6E6F2] bg-[#F7FAFC]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-[#243447]">
              {activeVariant.sku} ({activeVariant.color} • {activeVariant.size})
            </span>
            <StatusBadge status={nextStatus} />
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-[#E4ECF2] bg-white p-2.5">
              <p className="text-[#718096]">Sellable Stock</p>
              <p className="mt-1 flex items-center gap-1.5 font-semibold tabular-nums text-[#243447]">
                <span>{currentSellable}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#718096]" />
                <span
                  className={
                    nextSellable < 0
                      ? "text-[#D9534F]"
                      : nextSellable !== currentSellable
                        ? "text-[#1B679D]"
                        : ""
                  }
                >
                  {nextSellable} pcs
                </span>
              </p>
            </div>

            <div className="rounded-lg border border-[#E4ECF2] bg-white p-2.5">
              <p className="text-[#718096]">Defective Stock</p>
              <p className="mt-1 flex items-center gap-1.5 font-semibold tabular-nums text-[#243447]">
                <span>{currentDefective}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#718096]" />
                <span
                  className={
                    nextDefective < 0
                      ? "text-[#D9534F]"
                      : nextDefective !== currentDefective
                        ? "text-[#D99B32]"
                        : ""
                  }
                >
                  {nextDefective} pcs
                </span>
              </p>
            </div>
          </div>

          {wouldGoNegative && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#D9534F]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {nextSellable < 0
                ? `Only ${currentSellable} sellable pcs currently in stock. Reduce quantity to proceed.`
                : `Only ${currentDefective} defective pcs currently in stock. Reduce quantity to proceed.`}
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="adj-reason">Adjustment Reason *</Label>
        <Textarea
          id="adj-reason"
          rows={2}
          placeholder="e.g., Physical cycle count reconciliation / collar stain spotted in inspection"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={submitting}
          aria-invalid={submitAttempted && Boolean(validation.reasonError)}
        />
        <p
          className={`text-xs ${
            validation.reasonError
              ? submitAttempted || validation.reasonLength > 300
                ? "font-medium text-[#D9534F]"
                : "text-[#9C5700]"
              : "text-[#718096]"
          }`}
        >
          {validation.reasonLength < 5
            ? `${validation.reasonLength}/5 minimum characters`
            : validation.reasonLength > 300
              ? `${validation.reasonLength}/300 maximum characters exceeded`
              : `${validation.reasonLength}/5 minimum characters (ready)`}
        </p>
      </div>

      <div className="space-y-1">
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs text-[#243447]">
          <input
            type="checkbox"
            checked={confirmAdjustment}
            onChange={(e) => setConfirmAdjustment(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CBD5E1] text-[#2787C9] focus:ring-[#2787C9]"
            disabled={submitting}
          />
          <span>
            I confirm this manual inventory adjustment is verified and authorize recording an immutable Stock Movement & Audit Log entry.
          </span>
        </label>
        {!confirmAdjustment && (
          <p
            className={`px-1 text-xs ${
              submitAttempted
                ? "font-medium text-[#D9534F]"
                : "text-[#9C5700]"
            }`}
          >
            Tick to confirm this adjustment
          </p>
        )}
      </div>

      <DialogFooter className="gap-2 sm:gap-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Applying...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Confirm Adjustment
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  products,
  preselectedVariant,
  preselectedAction,
  onSuccess,
}: StockAdjustmentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#243447]">
            <SlidersHorizontal className="h-5 w-5 text-[#2787C9]" />
            Adjust Finished Goods Stock
          </DialogTitle>
          <DialogDescription>
            Every adjustment records an immutable Stock Movement and Audit Log. Negative stock is blocked.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <StockAdjustmentForm
            key={`${preselectedVariant?._id ?? "any"}-${preselectedAction ?? "INCREASE_SELLABLE"}-${products.length}`}
            products={products}
            preselectedVariant={preselectedVariant}
            preselectedAction={preselectedAction}
            onOpenChange={onOpenChange}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
