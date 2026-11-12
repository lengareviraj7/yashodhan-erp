"use client";

import React, { useState } from "react";
import { Palette, Plus, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  type NamedCodeOption,
} from "@/lib/domain/settings-defaults";

export interface CatalogMasterOptionsState {
  productCategories: string[];
  fabricTypes: string[];
  colorCatalog: string[];
  sleeveTypes: NamedCodeOption[];
  fitTypes: NamedCodeOption[];
}

interface CatalogOptionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentOptions: CatalogMasterOptionsState;
  onSaved: (updated: CatalogMasterOptionsState) => void;
}

function StringListEditor({
  label,
  helper,
  placeholder,
  items,
  onChange,
  onResetDefault,
}: {
  label: string;
  helper: string;
  placeholder: string;
  items: string[];
  onChange: (next: string[]) => void;
  onResetDefault: () => void;
}) {
  const { toast } = useToast();
  const [inputValue, setInputValue] = useState("");

  function handleAdd() {
    const clean = inputValue.trim();
    if (!clean) return;
    if (items.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setInputValue("");
      return;
    }
    onChange([...items, clean]);
    setInputValue("");
  }

  function handleRemove(val: string) {
    if (items.length <= 1) {
      toast({
        title: `Keep at least one ${label.toLowerCase()} option`,
        variant: "error",
      });
      return;
    }
    onChange(items.filter((x) => x !== val));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label className="text-sm font-semibold text-[#243447]">
            {label} ({items.length})
          </Label>
          <p className="text-xs text-[#718096]">{helper}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onResetDefault}>
          Reset Defaults
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
        {items.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
          >
            {item}
            <button
              type="button"
              onClick={() => handleRemove(item)}
              className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
              aria-label={`Remove ${item}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <Input
          placeholder={placeholder}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
        />
        <Button type="button" variant="secondary" onClick={handleAdd}>
          <Plus className="h-4 w-4" />
          Add
        </Button>
      </div>
    </div>
  );
}

function NamedOptionListEditor({
  label,
  helper,
  placeholder,
  items,
  onChange,
  onResetDefault,
}: {
  label: string;
  helper: string;
  placeholder: string;
  items: NamedCodeOption[];
  onChange: (next: NamedCodeOption[]) => void;
  onResetDefault: () => void;
}) {
  const { toast } = useToast();
  const [labelInput, setLabelInput] = useState("");

  function handleAdd() {
    const cleanLabel = labelInput.trim();
    if (!cleanLabel) return;
    const code = cleanLabel
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
    if (!code) return;
    if (
      items.some(
        (x) =>
          x.code.toLowerCase() === code.toLowerCase() ||
          x.label.toLowerCase() === cleanLabel.toLowerCase()
      )
    ) {
      setLabelInput("");
      return;
    }
    onChange([...items, { code, label: cleanLabel }]);
    setLabelInput("");
  }

  function handleRemove(code: string) {
    if (items.length <= 1) {
      toast({
        title: `Keep at least one ${label.toLowerCase()} option`,
        variant: "error",
      });
      return;
    }
    onChange(items.filter((x) => x.code !== code));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label className="text-sm font-semibold text-[#243447]">
            {label} ({items.length})
          </Label>
          <p className="text-xs text-[#718096]">{helper}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onResetDefault}>
          Reset Defaults
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
        {items.map((item) => (
          <span
            key={item.code}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
          >
            <span>{item.label}</span>
            <span className="font-mono text-[10px] text-[#718096]">
              ({item.code})
            </span>
            <button
              type="button"
              onClick={() => handleRemove(item.code)}
              className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
              aria-label={`Remove ${item.label}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <Input
          placeholder={placeholder}
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
        />
        <Button type="button" variant="secondary" onClick={handleAdd}>
          <Plus className="h-4 w-4" />
          Add
        </Button>
      </div>
    </div>
  );
}

export function CatalogOptionsDialog({
  open,
  onOpenChange,
  currentOptions,
  onSaved,
}: CatalogOptionsDialogProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<CatalogMasterOptionsState>(currentOptions);
  const [saving, setSaving] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft({
        productCategories: [...currentOptions.productCategories],
        fabricTypes: [...currentOptions.fabricTypes],
        colorCatalog: [...currentOptions.colorCatalog],
        sleeveTypes: currentOptions.sleeveTypes.map((s) => ({ ...s })),
        fitTypes: currentOptions.fitTypes.map((f) => ({ ...f })),
      });
    }
    onOpenChange(nextOpen);
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not save catalog options",
          description: data.error || "Please review the option values.",
          variant: "error",
        });
        return;
      }

      onSaved({
        productCategories: data.productCategories,
        fabricTypes: data.fabricTypes,
        colorCatalog: data.colorCatalog,
        sleeveTypes: data.sleeveTypes,
        fitTypes: data.fitTypes,
      });
      onOpenChange(false);
      toast({
        title: "Catalog master options saved",
        description:
          "Categories, fabrics, colours, sleeve types, and fit types updated dynamically across the ERP.",
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-[#2787C9]" />
            Configure Dynamic Catalog Options
          </DialogTitle>
          <DialogDescription>
            Customize product categories, fabric types, colours, sleeve styles,
            and fit options used across Product Catalog, Raw Materials, and
            Onboarding.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="categories" className="w-full">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="categories">Categories</TabsTrigger>
            <TabsTrigger value="fabrics">Fabrics</TabsTrigger>
            <TabsTrigger value="colors" className="gap-1">
              <Palette className="h-3.5 w-3.5" />
              Colours
            </TabsTrigger>
            <TabsTrigger value="styles">Sleeves &amp; Fits</TabsTrigger>
          </TabsList>

          <TabsContent value="categories" className="pt-3">
            <StringListEditor
              label="Product Categories"
              helper="Shown in Product dropdowns and catalog filters."
              placeholder="e.g. Kurta Shirt, Linen Resort, Oversized"
              items={draft.productCategories}
              onChange={(productCategories) =>
                setDraft((prev) => ({ ...prev, productCategories }))
              }
              onResetDefault={() =>
                setDraft((prev) => ({
                  ...prev,
                  productCategories: [...DEFAULT_PRODUCT_CATEGORIES],
                }))
              }
            />
          </TabsContent>

          <TabsContent value="fabrics" className="pt-3">
            <StringListEditor
              label="Fabric Types"
              helper="Shown in both Shirt Products and Raw Material fabric forms."
              placeholder="e.g. Khadi Cotton, Giza Cotton, Bamboo Linen"
              items={draft.fabricTypes}
              onChange={(fabricTypes) =>
                setDraft((prev) => ({ ...prev, fabricTypes }))
              }
              onResetDefault={() =>
                setDraft((prev) => ({
                  ...prev,
                  fabricTypes: [...DEFAULT_FABRIC_TYPES],
                }))
              }
            />
          </TabsContent>

          <TabsContent value="colors" className="pt-3">
            <StringListEditor
              label="Colour Quick-Add Catalog"
              helper="First colour is pre-selected for new products; all colours appear as quick-add chips."
              placeholder="e.g. Sage Green, Charcoal, Ivory"
              items={draft.colorCatalog}
              onChange={(colorCatalog) =>
                setDraft((prev) => ({ ...prev, colorCatalog }))
              }
              onResetDefault={() =>
                setDraft((prev) => ({
                  ...prev,
                  colorCatalog: [...DEFAULT_COLOR_CATALOG],
                }))
              }
            />
          </TabsContent>

          <TabsContent value="styles" className="space-y-5 pt-3">
            <NamedOptionListEditor
              label="Sleeve Types"
              helper="Configure sleeve style choices for shirts."
              placeholder="e.g. Three-Quarter Sleeve, Roll-Up Sleeve"
              items={draft.sleeveTypes}
              onChange={(sleeveTypes) =>
                setDraft((prev) => ({ ...prev, sleeveTypes }))
              }
              onResetDefault={() =>
                setDraft((prev) => ({
                  ...prev,
                  sleeveTypes: DEFAULT_SLEEVE_TYPES.map((o) => ({ ...o })),
                }))
              }
            />

            <NamedOptionListEditor
              label="Fit Types"
              helper="Configure garment fit choices for shirt styles."
              placeholder="e.g. Relaxed Fit, Comfort Fit, Boxy Fit"
              items={draft.fitTypes}
              onChange={(fitTypes) =>
                setDraft((prev) => ({ ...prev, fitTypes }))
              }
              onResetDefault={() =>
                setDraft((prev) => ({
                  ...prev,
                  fitTypes: DEFAULT_FIT_TYPES.map((o) => ({ ...o })),
                }))
              }
            />
          </TabsContent>
        </Tabs>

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
            {saving ? "Saving..." : "Save Catalog Options"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
