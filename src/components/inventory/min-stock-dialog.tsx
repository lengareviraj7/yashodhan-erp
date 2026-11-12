"use client";

import React, { useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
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
import { useToast } from "@/components/ui/toast";
import type { InventoryVariantDTO } from "@/services/inventory.service";

interface MinStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: InventoryVariantDTO | null;
  onSuccess: () => void;
}

function MinStockForm({
  variant,
  onOpenChange,
  onSuccess,
}: {
  variant: InventoryVariantDTO;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}) {
  const { toast } = useToast();
  const [minStockLevel, setMinStockLevel] = useState(
    String(variant.minStockLevel ?? 10)
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const val = Math.trunc(Number(minStockLevel));
    if (!Number.isFinite(val) || val < 0) {
      toast({
        variant: "error",
        title: "Enter a non-negative whole number",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/inventory/variants/${variant._id}/min-stock`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minStockLevel: val }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Failed to update minimum level",
          description: data.error || "Please try again.",
        });
        return;
      }

      toast({
        variant: "success",
        title: "Minimum stock alert updated",
        description: `${variant.sku} low-stock alert set to ${val} pcs.`,
      });
      onOpenChange(false);
      onSuccess();
    } catch {
      toast({
        variant: "error",
        title: "Network error while updating threshold",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs">
        <p className="font-semibold text-[#243447]">
          {variant.productName} ({variant.styleCode})
        </p>
        <p className="mt-1 font-mono text-[#718096]">
          {variant.sku} • {variant.color} • Size {variant.size}
        </p>
        <p className="mt-1.5 text-[#243447]">
          Current Sellable Stock:{" "}
          <strong className="tabular-nums">{variant.currentStock} pcs</strong>
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="min-stock-input">Minimum Stock Level (pcs) *</Label>
        <Input
          id="min-stock-input"
          type="number"
          min={0}
          step={1}
          value={minStockLevel}
          onChange={(e) => setMinStockLevel(e.target.value)}
          disabled={submitting}
          required
        />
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
              Saving...
            </>
          ) : (
            "Save Threshold"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function MinStockDialog({
  open,
  onOpenChange,
  variant,
  onSuccess,
}: MinStockDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#243447]">
            <BellRing className="h-5 w-5 text-[#2787C9]" />
            Set Minimum Stock Alert
          </DialogTitle>
          <DialogDescription>
            Trigger low-stock alerts on dashboard and inventory when sellable stock falls to or below this size threshold.
          </DialogDescription>
        </DialogHeader>

        {open && variant && (
          <MinStockForm
            key={`${variant._id}-${variant.minStockLevel}`}
            variant={variant}
            onOpenChange={onOpenChange}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
