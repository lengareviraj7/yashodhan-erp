"use client";

import React, { useMemo, useState } from "react";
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
import { formatPaiseINR, paiseToRupees, rupeesToPaise } from "@/lib/format";
import {
  buildTaxSelectOptions,
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  mergeDistinctStrings,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import type { HydratedRawMaterialDTO } from "@/services/raw-material.service";

interface RawMaterialFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMaterial: HydratedRawMaterialDTO | null;
  taxCategories?: TaxCategoryConfig[];
  defaultGstRate?: number;
  defaultReorderLevel?: number;
  fabricTypes?: string[];
  colorCatalog?: string[];
  onSaved: (material: HydratedRawMaterialDTO, isEdit: boolean) => void;
}

const UNIT_OPTIONS: Array<{ value: "METER" | "KG" | "PIECE"; label: string }> = [
  { value: "METER", label: "Metres (m)" },
  { value: "KG", label: "Kilograms (kg)" },
  { value: "PIECE", label: "Pieces (pcs)" },
];

export function RawMaterialFormDialog({
  open,
  onOpenChange,
  editingMaterial,
  taxCategories,
  defaultGstRate = 5,
  defaultReorderLevel = 50,
  fabricTypes,
  colorCatalog,
  onSaved,
}: RawMaterialFormDialogProps) {
  const { toast } = useToast();
  const isEdit = Boolean(editingMaterial);
  const stockLocked = Boolean(editingMaterial && editingMaterial.currentStock > 0);

  const fabricOptions = useMemo(
    () =>
      mergeDistinctStrings(
        fabricTypes && fabricTypes.length > 0
          ? fabricTypes
          : DEFAULT_FABRIC_TYPES,
        editingMaterial?.fabricType ? [editingMaterial.fabricType] : undefined
      ),
    [fabricTypes, editingMaterial]
  );

  const colorSuggestions = useMemo(
    () =>
      mergeDistinctStrings(
        colorCatalog && colorCatalog.length > 0
          ? colorCatalog
          : DEFAULT_COLOR_CATALOG,
        editingMaterial?.color ? [editingMaterial.color] : undefined
      ),
    [colorCatalog, editingMaterial]
  );

  const [code, setCode] = useState(editingMaterial?.code ?? "");
  const [name, setName] = useState(editingMaterial?.name ?? "");
  const [materialType, setMaterialType] = useState<"FABRIC" | "TRIM">(
    editingMaterial?.materialType ?? "FABRIC"
  );
  const [fabricType, setFabricType] = useState(
    editingMaterial?.fabricType ?? fabricOptions[0] ?? ""
  );
  const [customFabricMode, setCustomFabricMode] = useState(false);
  const [color, setColor] = useState(editingMaterial?.color ?? "");
  const [unit, setUnit] = useState<"METER" | "KG" | "PIECE">(
    editingMaterial?.unit ?? "METER"
  );
  const [reorderLevel, setReorderLevel] = useState(
    String(editingMaterial?.reorderLevel ?? defaultReorderLevel)
  );
  const [openingStock, setOpeningStock] = useState("0");
  const [avgCostPerUnit, setAvgCostPerUnit] = useState(
    editingMaterial
      ? String(paiseToRupees(editingMaterial.avgCostPerUnitPaise))
      : "0"
  );
  const [gsm, setGsm] = useState(
    editingMaterial?.gsm !== undefined ? String(editingMaterial.gsm) : ""
  );
  const [widthInches, setWidthInches] = useState(
    editingMaterial?.widthInches !== undefined
      ? String(editingMaterial.widthInches)
      : ""
  );
  const [hsnCode, setHsnCode] = useState(editingMaterial?.hsnCode ?? "5208");
  const [gstRate, setGstRate] = useState(
    String(editingMaterial?.gstRate ?? defaultGstRate)
  );
  const [isActive, setIsActive] = useState(editingMaterial?.isActive ?? true);
  const [saving, setSaving] = useState(false);

  const taxOptions = buildTaxSelectOptions(taxCategories, Number(gstRate));

  const openingQtyNum = Math.max(0, Number(openingStock || 0));
  const avgCostNum = Math.max(0, Number(avgCostPerUnit || 0));
  const estimatedOpeningValuePaise = Math.round(
    openingQtyNum * rupeesToPaise(avgCostNum)
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!code.trim() || code.trim().length < 2) {
      toast({
        title: "Invalid fabric code",
        description: "Enter a unique code of at least 2 characters.",
        variant: "error",
      });
      return;
    }
    if (!name.trim() || name.trim().length < 2) {
      toast({
        title: "Invalid fabric name",
        description: "Enter the fabric or material name.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        materialType,
        fabricType: fabricType.trim() || "Cotton",
        color: color.trim(),
        unit,
        reorderLevel: Math.max(0, Number(reorderLevel || 0)),
        gsm: gsm ? Number(gsm) : undefined,
        widthInches: widthInches ? Number(widthInches) : undefined,
        hsnCode: hsnCode.trim() || "5208",
        gstRate: Number(gstRate || 5),
        isActive,
      };

      if (!isEdit) {
        payload.openingStock = openingQtyNum;
        payload.avgCostPerUnit = avgCostNum;
      } else if (!stockLocked) {
        payload.avgCostPerUnit = avgCostNum;
      }

      const url = editingMaterial
        ? `/api/raw-materials/${editingMaterial._id}`
        : "/api/raw-materials";
      const method = editingMaterial ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: isEdit ? "Update failed" : "Could not add material",
          description: data.error || "Please check all fields and try again.",
          variant: "error",
        });
        return;
      }

      onSaved(data.material as HydratedRawMaterialDTO, isEdit);
      onOpenChange(false);
      toast({
        title: isEdit ? "Material updated" : "Raw material created",
        description: `${data.material.code} — ${data.material.name}`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? `Edit Material — ${editingMaterial?.code}`
              : "Add Raw Fabric / Trim"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update fabric catalog specifications. Stock levels only move via Purchases & Adjustments."
              : "Register a fabric roll or trim item. Default unit for fabric is Metres."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Fabric Code *</Label>
              <Input
                placeholder="FAB-LIN-WHT"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Material Type</Label>
              <NativeSelect
                value={materialType}
                onChange={(e) =>
                  setMaterialType(e.target.value as "FABRIC" | "TRIM")
                }
              >
                <option value="FABRIC">Fabric (Rolls / Bolts)</option>
                <option value="TRIM">Trim (Buttons / Labels / Thread)</option>
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Fabric / Material Name *</Label>
            <Input
              placeholder="e.g. Pure Linen 60 Lea White"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>Fabric Type</Label>
                <button
                  type="button"
                  onClick={() => setCustomFabricMode((v) => !v)}
                  className="cursor-pointer text-[11px] font-medium text-[#2787C9] hover:underline"
                >
                  {customFabricMode ? "List" : "+ Custom"}
                </button>
              </div>
              {customFabricMode ||
              (fabricType &&
                !fabricOptions.some(
                  (f) => f.toLowerCase() === fabricType.toLowerCase()
                )) ? (
                <Input
                  placeholder="Enter fabric type..."
                  value={fabricType}
                  onChange={(e) => setFabricType(e.target.value)}
                />
              ) : (
                <NativeSelect
                  value={fabricType}
                  onChange={(e) => {
                    if (e.target.value === "__CUSTOM__") {
                      setCustomFabricMode(true);
                      setFabricType("");
                    } else {
                      setFabricType(e.target.value);
                    }
                  }}
                >
                  {fabricOptions.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Fabric...</option>
                </NativeSelect>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Colour</Label>
              <Input
                list="rm-color-suggestions"
                placeholder="White / Sky Blue"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
              <datalist id="rm-color-suggestions">
                {colorSuggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label>Unit</Label>
              <NativeSelect
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value as "METER" | "KG" | "PIECE")
                }
              >
                {UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>
                Min Stock Level ({unit === "METER" ? "m" : unit.toLowerCase()})
              </Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
              />
            </div>

            {!isEdit && (
              <div className="space-y-1.5">
                <Label>
                  Opening Stock ({unit === "METER" ? "m" : unit.toLowerCase()})
                </Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={openingStock}
                  onChange={(e) => setOpeningStock(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>
                {isEdit ? "Average Cost (₹/unit)" : "Opening Cost (₹/unit)"}
              </Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={avgCostPerUnit}
                disabled={stockLocked}
                onChange={(e) => setAvgCostPerUnit(e.target.value)}
              />
              {stockLocked && (
                <p className="text-[11px] text-[#718096]">
                  Locked while stock &gt; 0. Updates via Purchases.
                </p>
              )}
            </div>
          </div>

          {!isEdit && openingQtyNum > 0 && (
            <div className="rounded-lg border border-[#69B6E6]/40 bg-[#EAF5FC]/70 px-3.5 py-2.5 text-xs text-[#243447]">
              Opening movement of{" "}
              <span className="font-semibold">
                {openingQtyNum} {unit}
              </span>{" "}
              at{" "}
              <span className="font-semibold">
                {formatPaiseINR(rupeesToPaise(avgCostNum))}/unit
              </span>{" "}
              (Valuation:{" "}
              <span className="font-bold text-[#2787C9]">
                {formatPaiseINR(estimatedOpeningValuePaise)}
              </span>
              ).
            </div>
          )}

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>GSM</Label>
              <Input
                type="number"
                min={0}
                placeholder="135"
                value={gsm}
                onChange={(e) => setGsm(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Width (in)</Label>
              <Input
                type="number"
                min={0}
                placeholder="58"
                value={widthInches}
                onChange={(e) => setWidthInches(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>HSN Code</Label>
              <Input
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>GST Slab %</Label>
              <NativeSelect
                value={gstRate}
                onChange={(e) => setGstRate(e.target.value)}
              >
                {taxOptions.map((opt) => (
                  <option key={opt.code} value={String(opt.gstRate)}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {isEdit && (
            <div className="flex flex-col gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-[#243447]">Catalog Status</p>
                <p className="text-xs text-[#718096]">
                  Inactive materials keep ledger history but are excluded from new purchases.
                </p>
              </div>
              <NativeSelect
                className="sm:w-32"
                value={isActive ? "ACTIVE" : "INACTIVE"}
                onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </NativeSelect>
            </div>
          )}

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
              {saving
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Create Raw Material"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
