"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Ruler, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  mergeDistinctStrings,
  STANDARD_DEFAULT_SIZES,
  type SizeCatalogItem,
} from "@/lib/domain/settings-defaults";

interface SizeSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSizes: string[];
  sizeCatalog?: SizeCatalogItem[];
  observedSizes?: string[];
  onSaved: (updated: {
    defaultSizes: string[];
    sizeCatalog: SizeCatalogItem[];
  }) => void;
}

export function SizeSettingsDialog({
  open,
  onOpenChange,
  currentSizes,
  sizeCatalog,
  observedSizes,
  onSaved,
}: SizeSettingsDialogProps) {
  const { toast } = useToast();
  const [sizes, setSizes] = useState<string[]>(currentSizes);
  const [customSize, setCustomSize] = useState("");
  const [saving, setSaving] = useState(false);

  const knownPoolSizes = useMemo(() => {
    const catalogCodes = (sizeCatalog ?? []).map((item) => item.code);
    return mergeDistinctStrings(
      sizes,
      currentSizes,
      catalogCodes,
      observedSizes,
      STANDARD_DEFAULT_SIZES
    ).map((s) => s.toUpperCase());
  }, [sizes, currentSizes, sizeCatalog, observedSizes]);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setSizes(
        currentSizes.length > 0
          ? [...currentSizes]
          : [...STANDARD_DEFAULT_SIZES]
      );
      setCustomSize("");
    }
    onOpenChange(nextOpen);
  }

  function togglePoolSize(sz: string) {
    const upper = sz.toUpperCase();
    if (sizes.includes(upper)) {
      if (sizes.length <= 1) {
        toast({
          title: "At least one size required",
          variant: "error",
        });
        return;
      }
      setSizes((prev) => prev.filter((x) => x !== upper));
    } else {
      setSizes((prev) => [...prev, upper]);
    }
  }

  function addCustomSize() {
    const clean = customSize.trim().toUpperCase();
    if (!clean) return;
    if (clean.length > 16) {
      toast({
        title: "Size label too long (max 16 chars)",
        variant: "error",
      });
      return;
    }
    if (sizes.includes(clean)) {
      setCustomSize("");
      return;
    }
    setSizes((prev) => [...prev, clean]);
    setCustomSize("");
  }

  function moveSize(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= sizes.length) return;
    setSizes((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  }

  async function handleSave() {
    if (sizes.length === 0) {
      toast({ title: "Select at least one size", variant: "error" });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings/sizes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultSizes: sizes }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not save sizes",
          description: data.error || "Please check size values.",
          variant: "error",
        });
        return;
      }

      onSaved({
        defaultSizes: data.defaultSizes,
        sizeCatalog: data.sizeCatalog ?? [],
      });
      onOpenChange(false);
      toast({
        title: "Available sizes updated",
        description: `Configured sizes: ${data.defaultSizes.join(", ")}`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ruler className="h-5 w-5 text-[#2787C9]" />
            Configure Available Shirt Sizes
          </DialogTitle>
          <DialogDescription>
            Sizes configured here populate new product variants and size filters
            across the ERP.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Active Size Sequence ({sizes.length})</Label>
            <div className="flex flex-wrap gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
              {sizes.map((sz, idx) => (
                <div
                  key={sz}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#69B6E6]/45 bg-white px-2 py-1 text-xs font-semibold text-[#243447]"
                >
                  <button
                    type="button"
                    onClick={() => moveSize(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-[#718096] hover:bg-[#EAF5FC] hover:text-[#2787C9] disabled:opacity-30"
                    aria-label={`Move ${sz} left`}
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <span className="px-1 font-mono text-[#1B679D]">{sz}</span>
                  <button
                    type="button"
                    onClick={() => moveSize(idx, 1)}
                    disabled={idx === sizes.length - 1}
                    className="rounded p-1 text-[#718096] hover:bg-[#EAF5FC] hover:text-[#2787C9] disabled:opacity-30"
                    aria-label={`Move ${sz} right`}
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePoolSize(sz)}
                    className="rounded p-1 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                    aria-label={`Remove size ${sz}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Configured &amp; Observed Sizes ({knownPoolSizes.length})</Label>
            <div className="flex flex-wrap gap-1.5">
              {knownPoolSizes.map((sz) => {
                const active = sizes.includes(sz);
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => togglePoolSize(sz)}
                    className="cursor-pointer"
                  >
                    <Badge
                      variant={active ? "default" : "outline"}
                      className="min-h-9 px-3 text-xs"
                    >
                      {active ? "✓ " : "+ "}
                      {sz}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="custom-size-setting">Add Custom Size</Label>
            <div className="flex gap-2">
              <Input
                id="custom-size-setting"
                placeholder="e.g. 5XL, 38, TALL-L, FREE"
                value={customSize}
                onChange={(e) => setCustomSize(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomSize();
                  }
                }}
              />
              <Button type="button" variant="secondary" onClick={addCustomSize}>
                <Plus className="h-4 w-4" />
                Add
              </Button>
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
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save Size Settings"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
