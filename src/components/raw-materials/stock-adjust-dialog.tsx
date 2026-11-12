"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { paiseToRupees } from "@/lib/format";
import type { HydratedRawMaterialDTO } from "@/services/raw-material.service";

interface StockAdjustDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  material: HydratedRawMaterialDTO | null;
  onAdjusted: () => Promise<void> | void;
}

export function StockAdjustDialog({
  open,
  onOpenChange,
  material,
  onAdjusted,
}: StockAdjustDialogProps) {
  const { toast } = useToast();

  const [adjustmentType, setAdjustmentType] = useState<
    "ADJUSTMENT_IN" | "ADJUSTMENT_OUT"
  >("ADJUSTMENT_IN");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState(
    material ? String(paiseToRupees(material.avgCostPerUnitPaise)) : "0"
  );
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  if (!material) return null;
  const unitLabel =
    material.unit === "METER"
      ? "m"
      : material.unit === "KG"
        ? "kg"
        : "pcs";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!material) return;

    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast({
        title: "Invalid quantity",
        description: "Enter a quantity greater than zero.",
        variant: "error",
      });
      return;
    }
    if (notes.trim().length < 3) {
      toast({
        title: "Audit note required",
        description: "Provide at least 3 characters explaining the adjustment.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/raw-materials/${material._id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adjustmentType,
          quantity: qtyNum,
          unitCost:
            adjustmentType === "ADJUSTMENT_IN" && unitCost !== ""
              ? Number(unitCost)
              : undefined,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Adjustment rejected",
          description: data.error || "Unable to adjust stock.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onAdjusted();
      toast({
        title: "Stock adjusted",
        description: `${material.code} balance is now ${data.material.currentStock} ${unitLabel}`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust Stock — {material.code}</DialogTitle>
          <DialogDescription>
            {material.name} {material.color ? `(${material.color})` : ""} •
            Current Balance:{" "}
            <span className="font-semibold text-[#243447]">
              {material.currentStock} {unitLabel}
            </span>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Adjustment Type</Label>
              <NativeSelect
                value={adjustmentType}
                onChange={(e) =>
                  setAdjustmentType(
                    e.target.value as "ADJUSTMENT_IN" | "ADJUSTMENT_OUT"
                  )
                }
              >
                <option value="ADJUSTMENT_IN">Add Stock (+)</option>
                <option value="ADJUSTMENT_OUT">Deduct Stock (-)</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Quantity ({unitLabel}) *</Label>
              <Input
                type="number"
                min={0.01}
                step="0.01"
                placeholder="10"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
          </div>

          {adjustmentType === "ADJUSTMENT_IN" && (
            <div className="space-y-1.5">
              <Label>Unit Valuation Cost (₹/{unitLabel})</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Reason / Audit Note *</Label>
            <Input
              placeholder="e.g. Physical roll count variance / Damaged cut"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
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
            <Button type="submit" disabled={saving}>
              {saving ? "Updating..." : "Confirm Adjustment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
