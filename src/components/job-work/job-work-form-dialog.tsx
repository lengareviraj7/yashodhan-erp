"use client";

import React, { useMemo, useState } from "react";
import { Plus, Send, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import {
  compareShirtSizes,
  type ProductionAllocationMethod,
} from "@/lib/domain/product-pricing";
import {
  formatNumber,
  formatPaiseINR,
  paiseToRupees,
  toISODateInput,
} from "@/lib/format";
import type { JobWorkOrderDTO } from "@/services/job-work.service";

export interface JobWorkWorkerOption {
  _id: string;
  name: string;
  city: string;
  phone: string;
  defaultStitchingRatePaise: number;
}

export interface JobWorkProductOption {
  _id: string;
  styleCode: string;
  name: string;
  fabricType: string;
  colors: string[];
  variants: Array<{
    _id: string;
    sku: string;
    color: string;
    size: string;
    currentStock: number;
    isActive: boolean;
  }>;
}

export interface JobWorkMaterialOption {
  _id: string;
  code: string;
  name: string;
  materialType: "FABRIC" | "TRIM";
  color: string;
  unit: "METER" | "KG" | "PIECE";
  currentStock: number;
  avgCostPerUnitPaise: number;
}

interface MaterialRowDraft {
  id: string;
  rawMaterialId: string;
  quantityIssued: string;
}

interface JobWorkFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingOrder?: JobWorkOrderDTO | null;
  jobWorkers: JobWorkWorkerOption[];
  products: JobWorkProductOption[];
  rawMaterials: JobWorkMaterialOption[];
  preferredSizes?: string[];
  defaultJobWorkerId?: string;
  onSaved: (
    order: JobWorkOrderDTO,
    action: "DRAFT" | "DISPATCHED" | "UPDATED"
  ) => Promise<void> | void;
}

function unitShort(unit: string): string {
  if (unit === "METER") return "m";
  if (unit === "KG") return "kg";
  return "pcs";
}

export function JobWorkFormDialog({
  open,
  onOpenChange,
  editingOrder,
  jobWorkers,
  products,
  rawMaterials,
  preferredSizes = [],
  defaultJobWorkerId,
  onSaved,
}: JobWorkFormDialogProps) {
  const { toast } = useToast();
  const isEditingDraft = Boolean(editingOrder && editingOrder.status === "DRAFT");

  const initialWorkerId = editingOrder
    ? editingOrder.jobWorkerId
    : defaultJobWorkerId && jobWorkers.some((w) => w._id === defaultJobWorkerId)
      ? defaultJobWorkerId
      : (jobWorkers[0]?._id ?? "");

  const initialWorker = jobWorkers.find((w) => w._id === initialWorkerId);

  const initialProductId = editingOrder
    ? editingOrder.productStyleId
    : (products[0]?._id ?? "");

  const initialProduct = products.find((p) => p._id === initialProductId);

  const initialColor = editingOrder
    ? editingOrder.primaryColor
    : (initialProduct?.colors[0] ??
        initialProduct?.variants.find((v) => v.isActive)?.color ??
        "");

  const [challanNumber, setChallanNumber] = useState(
    editingOrder?.challanNumber ?? ""
  );
  const [jobWorkerId, setJobWorkerId] = useState(initialWorkerId);
  const [orderDate, setOrderDate] = useState(() =>
    editingOrder
      ? toISODateInput(new Date(editingOrder.orderDate))
      : toISODateInput()
  );
  const [expectedReturnDate, setExpectedReturnDate] = useState(() =>
    editingOrder?.expectedReturnDate
      ? toISODateInput(new Date(editingOrder.expectedReturnDate))
      : ""
  );
  const [productStyleId, setProductStyleId] = useState(initialProductId);
  const [primaryColor, setPrimaryColor] = useState(initialColor);

  const [plannedQtyByVariant, setPlannedQtyByVariant] = useState<
    Record<string, string>
  >(() => {
    const map: Record<string, string> = {};
    if (editingOrder) {
      for (const tv of editingOrder.targetVariants) {
        map[tv.productVariantId] = String(tv.plannedQty);
      }
    }
    return map;
  });

  const [materialRows, setMaterialRows] = useState<MaterialRowDraft[]>(() => {
    if (editingOrder && editingOrder.rawMaterialsIssued.length > 0) {
      return editingOrder.rawMaterialsIssued.map((m, idx) => ({
        id: `mat-init-${idx + 1}`,
        rawMaterialId: m.rawMaterialId,
        quantityIssued: String(m.quantityIssued),
      }));
    }
    const defaultMat =
      rawMaterials.find((m) => m.materialType === "FABRIC" && m.currentStock > 0) ??
      rawMaterials[0];
    return defaultMat
      ? [
          {
            id: "mat-1",
            rawMaterialId: defaultMat._id,
            quantityIssued: "",
          },
        ]
      : [];
  });

  const [agreedStitchingRate, setAgreedStitchingRate] = useState(() =>
    editingOrder
      ? String(paiseToRupees(editingOrder.agreedStitchingRatePerPiecePaise))
      : initialWorker?.defaultStitchingRatePaise
        ? String(paiseToRupees(initialWorker.defaultStitchingRatePaise))
        : "65"
  );
  const [rateManuallyChanged, setRateManuallyChanged] = useState(isEditingDraft);
  const [accessoriesSummary, setAccessoriesSummary] = useState(
    editingOrder?.accessoriesSummary ?? ""
  );
  const [accessoriesCost, setAccessoriesCost] = useState(
    editingOrder?.accessoriesCostPaise
      ? String(paiseToRupees(editingOrder.accessoriesCostPaise))
      : "0"
  );
  const [costAllocationMethod, setCostAllocationMethod] =
    useState<ProductionAllocationMethod>(
      editingOrder?.costAllocationMethod ?? "EQUAL_PER_GOOD_SHIRT"
    );
  const [instructions, setInstructions] = useState(
    editingOrder?.instructions ?? ""
  );
  const [notes, setNotes] = useState(editingOrder?.notes ?? "");
  const [bulkQty, setBulkQty] = useState("20");
  const [submittingMode, setSubmittingMode] = useState<
    "DRAFT" | "DISPATCHED" | null
  >(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p._id === productStyleId) ?? null,
    [products, productStyleId]
  );

  const availableColors = useMemo(() => {
    if (!selectedProduct) return [];
    const set = new Set<string>();
    for (const c of selectedProduct.colors) set.add(c);
    for (const v of selectedProduct.variants) {
      if (v.isActive) set.add(v.color);
    }
    return Array.from(set);
  }, [selectedProduct]);

  const colorVariants = useMemo(() => {
    if (!selectedProduct || !primaryColor) return [];
    const targetColor = primaryColor.trim().toLowerCase();
    return selectedProduct.variants
      .filter((v) => v.isActive && v.color.trim().toLowerCase() === targetColor)
      .sort((a, b) => compareShirtSizes(a.size, b.size, preferredSizes));
  }, [selectedProduct, primaryColor, preferredSizes]);

  const totalPlannedShirts = useMemo(() => {
    let total = 0;
    for (const v of colorVariants) {
      const q = Math.floor(Number(plannedQtyByVariant[v._id] || 0));
      if (Number.isFinite(q) && q > 0) total += q;
    }
    return total;
  }, [colorVariants, plannedQtyByVariant]);

  const materialEstimate = useMemo(() => {
    let totalFabricQty = 0;
    let totalMaterialCostPaise = 0;
    for (const row of materialRows) {
      const mat = rawMaterials.find((m) => m._id === row.rawMaterialId);
      const qty = Number(row.quantityIssued || 0);
      if (mat && Number.isFinite(qty) && qty > 0) {
        if (mat.materialType === "FABRIC") {
          totalFabricQty += qty;
        }
        totalMaterialCostPaise += Math.round(qty * mat.avgCostPerUnitPaise);
      }
    }
    const extraAccPaise = Math.round(
      Math.max(0, Number(accessoriesCost || 0)) * 100
    );
    const stitchPaise = Math.round(
      totalPlannedShirts * Math.max(0, Number(agreedStitchingRate || 0)) * 100
    );
    return {
      totalFabricQty: Math.round(totalFabricQty * 100) / 100,
      totalMaterialCostPaise,
      extraAccPaise,
      stitchPaise,
      estTotalCostPaise: totalMaterialCostPaise + extraAccPaise + stitchPaise,
    };
  }, [
    materialRows,
    rawMaterials,
    accessoriesCost,
    totalPlannedShirts,
    agreedStitchingRate,
  ]);

  function handleWorkerChange(nextWorkerId: string) {
    setJobWorkerId(nextWorkerId);
    if (!rateManuallyChanged) {
      const w = jobWorkers.find((x) => x._id === nextWorkerId);
      if (w && w.defaultStitchingRatePaise > 0) {
        setAgreedStitchingRate(String(paiseToRupees(w.defaultStitchingRatePaise)));
      }
    }
  }

  function handleProductChange(nextProductId: string) {
    setProductStyleId(nextProductId);
    const prod = products.find((p) => p._id === nextProductId);
    const nextColor =
      prod?.colors[0] ?? prod?.variants.find((v) => v.isActive)?.color ?? "";
    setPrimaryColor(nextColor);
    setPlannedQtyByVariant({});
  }

  function handleColorChange(nextColor: string) {
    setPrimaryColor(nextColor);
    setPlannedQtyByVariant({});
  }

  function applyBulkQtyToAllSizes() {
    const qty = Math.floor(Number(bulkQty || 0));
    if (!Number.isFinite(qty) || qty <= 0) return;
    const next: Record<string, string> = {};
    for (const v of colorVariants) {
      next[v._id] = String(qty);
    }
    setPlannedQtyByVariant(next);
  }

  function addMaterialRow() {
    const pickedIds = new Set(materialRows.map((r) => r.rawMaterialId));
    const unused =
      rawMaterials.find((m) => !pickedIds.has(m._id) && m.currentStock > 0) ??
      rawMaterials.find((m) => !pickedIds.has(m._id)) ??
      rawMaterials[0];
    if (!unused) return;
    setMaterialRows((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}-${prev.length + 1}`,
        rawMaterialId: unused._id,
        quantityIssued: "",
      },
    ]);
  }

  function removeMaterialRow(id: string) {
    setMaterialRows((prev) => prev.filter((r) => r.id !== id));
  }

  async function handleSave(mode: "DRAFT" | "DISPATCHED") {
    if (!jobWorkerId) {
      toast({
        title: "Select Job Worker",
        description: "Choose a garment unit or add one first.",
        variant: "error",
      });
      return;
    }
    if (!productStyleId || !primaryColor) {
      toast({
        title: "Select Product & Colour",
        description: "Choose a shirt style and colour for this production batch.",
        variant: "error",
      });
      return;
    }

    const targetVariants = colorVariants
      .map((v) => ({
        productVariantId: v._id,
        plannedQty: Math.floor(Number(plannedQtyByVariant[v._id] || 0)),
      }))
      .filter((r) => Number.isFinite(r.plannedQty) && r.plannedQty > 0);

    if (targetVariants.length === 0) {
      toast({
        title: "Enter Planned Quantities",
        description: "Specify planned pieces for at least one shirt size.",
        variant: "error",
      });
      return;
    }

    const rawMaterialsIssued = materialRows
      .filter((r) => r.rawMaterialId && Number(r.quantityIssued || 0) > 0)
      .map((r) => ({
        rawMaterialId: r.rawMaterialId,
        quantityIssued: Number(r.quantityIssued),
      }));

    if (mode === "DISPATCHED" && rawMaterialsIssued.length === 0) {
      toast({
        title: "Select Raw Fabric / Material",
        description:
          "Enter at least one fabric/trim quantity before dispatching material to the job worker.",
        variant: "error",
      });
      return;
    }

    if (mode === "DISPATCHED") {
      // Consolidate per-material quantities client-side to warn early if insufficient stock
      const reqByMat = new Map<string, number>();
      for (const r of rawMaterialsIssued) {
        reqByMat.set(
          r.rawMaterialId,
          (reqByMat.get(r.rawMaterialId) ?? 0) + r.quantityIssued
        );
      }
      for (const [matId, reqQty] of reqByMat.entries()) {
        const mat = rawMaterials.find((m) => m._id === matId);
        if (mat && reqQty > mat.currentStock + 0.0001) {
          toast({
            title: "Insufficient Raw Material Stock",
            description: `${mat.name} (${mat.code}) only has ${mat.currentStock} ${unitShort(mat.unit)} available.`,
            variant: "error",
          });
          return;
        }
      }
    }

    setSubmittingMode(mode);
    try {
      if (isEditingDraft && editingOrder) {
        const patchRes = await fetch(`/api/job-work/${editingOrder._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobWorkerId,
            productStyleId,
            primaryColor,
            orderDate,
            expectedReturnDate,
            rawMaterialsIssued,
            targetVariants,
            agreedStitchingRatePerPiece: Math.max(
              0,
              Number(agreedStitchingRate || 0)
            ),
            accessoriesSummary: accessoriesSummary.trim(),
            accessoriesCost: Math.max(0, Number(accessoriesCost || 0)),
            costAllocationMethod,
            instructions: instructions.trim(),
            notes: notes.trim(),
          }),
        });
        const patchData = await patchRes.json();
        if (!patchRes.ok) {
          toast({
            title: "Update failed",
            description: patchData.error || "Check order inputs.",
            variant: "error",
          });
          return;
        }

        if (mode === "DISPATCHED") {
          const dispRes = await fetch(
            `/api/job-work/${editingOrder._id}/dispatch`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                dispatchDate: orderDate,
                rawMaterialsIssued,
                instructions: instructions.trim(),
                notes: notes.trim(),
              }),
            }
          );
          const dispData = await dispRes.json();
          if (!dispRes.ok) {
            toast({
              title: "Dispatch failed",
              description:
                dispData.error || "Unable to issue raw material from stock.",
              variant: "error",
            });
            return;
          }
          onOpenChange(false);
          await onSaved(dispData.order as JobWorkOrderDTO, "DISPATCHED");
          toast({
            title: "Challan Dispatched",
            description: `${dispData.order.challanNumber} issued to ${dispData.order.jobWorkerName}. Raw material stock deducted.`,
            variant: "success",
          });
          return;
        }

        onOpenChange(false);
        await onSaved(patchData.order as JobWorkOrderDTO, "UPDATED");
        toast({
          title: "Draft Updated",
          description: patchData.order.challanNumber,
          variant: "success",
        });
        return;
      }

      const payload: Record<string, unknown> = {
        jobWorkerId,
        productStyleId,
        primaryColor,
        orderDate,
        dispatchDate: mode === "DISPATCHED" ? orderDate : "",
        expectedReturnDate,
        status: mode === "DISPATCHED" ? "ISSUED" : "DRAFT",
        rawMaterialsIssued,
        targetVariants,
        agreedStitchingRatePerPiece: Math.max(
          0,
          Number(agreedStitchingRate || 0)
        ),
        accessoriesSummary: accessoriesSummary.trim(),
        accessoriesCost: Math.max(0, Number(accessoriesCost || 0)),
        costAllocationMethod,
        instructions: instructions.trim(),
        notes: notes.trim(),
      };
      if (challanNumber.trim()) {
        payload.challanNumber = challanNumber.trim().toUpperCase();
      }

      const res = await fetch("/api/job-work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: mode === "DISPATCHED" ? "Dispatch failed" : "Save failed",
          description: data.error || "Please verify batch details.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onSaved(data.order as JobWorkOrderDTO, mode);
      toast({
        title:
          mode === "DISPATCHED"
            ? "Job Work Challan Dispatched"
            : "Draft Job Work Saved",
        description: `${data.order.challanNumber} • ${data.order.totalPlannedPieces} shirts (${data.order.primaryColor})`,
        variant: "success",
      });
    } finally {
      setSubmittingMode(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isEditingDraft
              ? `Edit Draft Job Work — ${editingOrder?.challanNumber}`
              : "New Job Work Order & Material Issue"}
          </DialogTitle>
          <DialogDescription>
            Select garment unit, shirt design, colour, size-wise quantities, and
            fabric to issue. Saving a draft keeps raw stock untouched; Dispatch
            atomically deducts fabric meters.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Job Worker / Garment Unit *</Label>
              <NativeSelect
                value={jobWorkerId}
                onChange={(e) => handleWorkerChange(e.target.value)}
              >
                {jobWorkers.length === 0 && (
                  <option value="">No active job workers found</option>
                )}
                {jobWorkers.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name}
                    {w.city ? ` (${w.city})` : ""}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label>Order Date *</Label>
              <Input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Expected Completion</Label>
              <Input
                type="date"
                value={expectedReturnDate}
                onChange={(e) => setExpectedReturnDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Product Design *</Label>
              <NativeSelect
                value={productStyleId}
                onChange={(e) => handleProductChange(e.target.value)}
              >
                {products.length === 0 && (
                  <option value="">No active products found</option>
                )}
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.styleCode} — {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label>Colour *</Label>
              <NativeSelect
                value={primaryColor}
                onChange={(e) => handleColorChange(e.target.value)}
              >
                {availableColors.length === 0 && (
                  <option value="">No active colours</option>
                )}
                {availableColors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label>Order / Challan # (Optional)</Label>
              <Input
                disabled={isEditingDraft}
                placeholder="Auto (JOB-YYYY-XXXX)"
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
              />
            </div>
          </div>

          {/* Size-Wise Planned Quantities */}
          <div className="space-y-2.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#243447]">
                  Size-Wise Planned Output ({primaryColor || "Select Colour"})
                </p>
                <p className="text-[11px] text-[#718096]">
                  Expected Total:{" "}
                  <span className="font-bold text-[#2787C9]">
                    {totalPlannedShirts} shirts
                  </span>
                </p>
              </div>
              {colorVariants.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    className="h-9 w-20 text-xs"
                    value={bulkQty}
                    onChange={(e) => setBulkQty(e.target.value)}
                    aria-label="Bulk planned quantity per size"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={applyBulkQtyToAllSizes}
                  >
                    Fill All Sizes
                  </Button>
                </div>
              )}
            </div>

            {colorVariants.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E4ECF2] bg-white px-3 py-4 text-center text-xs text-[#718096]">
                No active SKUs found for {primaryColor || "this product"}. Add
                size variants in Products first.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
                {colorVariants.map((v) => (
                  <div
                    key={v._id}
                    className="rounded-lg border border-[#E4ECF2] bg-white p-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-bold text-[#243447]">
                        {v.size}
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
                        Stk: {v.currentStock}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-[#718096]">
                      {v.sku}
                    </p>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0"
                      className="mt-2 h-10 text-sm font-semibold"
                      aria-label={`Planned quantity for size ${v.size}`}
                      value={plannedQtyByVariant[v._id] ?? ""}
                      onChange={(e) =>
                        setPlannedQtyByVariant((prev) => ({
                          ...prev,
                          [v._id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Raw Fabric & Trims Issue */}
          <div className="space-y-2.5 rounded-xl border border-[#E4ECF2] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#243447]">
                  Raw Fabric & Trims Issued
                </p>
                <p className="text-[11px] text-[#718096]">
                  Fabric is measured in metres and deducted from inventory when
                  dispatched.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addMaterialRow}
                disabled={rawMaterials.length === 0}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Material
              </Button>
            </div>

            {materialRows.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E4ECF2] bg-[#F7FAFC] px-3 py-3 text-center text-xs text-[#718096]">
                No raw material rows added yet. Click Add Material to issue
                fabric rolls.
              </p>
            ) : (
              <div className="space-y-2">
                {materialRows.map((row) => {
                  const mat = rawMaterials.find(
                    (m) => m._id === row.rawMaterialId
                  );
                  const qtyNum = Number(row.quantityIssued || 0);
                  const overStock = mat ? qtyNum > mat.currentStock : false;
                  return (
                    <div
                      key={row.id}
                      className="flex flex-col gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <NativeSelect
                          value={row.rawMaterialId}
                          onChange={(e) =>
                            setMaterialRows((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? { ...x, rawMaterialId: e.target.value }
                                  : x
                              )
                            )
                          }
                        >
                          {rawMaterials.map((m) => (
                            <option key={m._id} value={m._id}>
                              [{m.materialType}] {m.code} — {m.name}
                              {m.color ? ` (${m.color})` : ""} • Avail:{" "}
                              {formatNumber(m.currentStock)}{" "}
                              {unitShort(m.unit)} @{" "}
                              {formatPaiseINR(m.avgCostPerUnitPaise)}
                            </option>
                          ))}
                        </NativeSelect>
                        {mat && (
                          <p
                            className={`text-[11px] ${
                              overStock ? "font-semibold text-[#D9534F]" : "text-[#718096]"
                            }`}
                          >
                            Available: {formatNumber(mat.currentStock)}{" "}
                            {unitShort(mat.unit)} • Avg Cost:{" "}
                            {formatPaiseINR(mat.avgCostPerUnitPaise)}/
                            {unitShort(mat.unit)}
                            {qtyNum > 0
                              ? ` • Est. Value: ${formatPaiseINR(
                                  Math.round(qtyNum * mat.avgCostPerUnitPaise)
                                )}`
                              : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 sm:w-44">
                        <Input
                          type="number"
                          min={0.01}
                          step="0.01"
                          placeholder={
                            mat ? `Qty (${unitShort(mat.unit)})` : "Qty"
                          }
                          value={row.quantityIssued}
                          onChange={(e) =>
                            setMaterialRows((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? { ...x, quantityIssued: e.target.value }
                                  : x
                              )
                            )
                          }
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Remove material row"
                          onClick={() => removeMaterialRow(row.id)}
                        >
                          <Trash2 className="h-4 w-4 text-[#D9534F]" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Stitching Rate, Accessories & Allocation */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Agreed Stitching Rate (₹/shirt) *</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={agreedStitchingRate}
                onChange={(e) => {
                  setRateManuallyChanged(true);
                  setAgreedStitchingRate(e.target.value);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Accessories Extra Cost (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Buttons / collar fusing / thread"
                value={accessoriesCost}
                onChange={(e) => setAccessoriesCost(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Batch Costing Method</Label>
              <NativeSelect
                value={costAllocationMethod}
                onChange={(e) =>
                  setCostAllocationMethod(
                    e.target.value as ProductionAllocationMethod
                  )
                }
              >
                <option value="EQUAL_PER_GOOD_SHIRT">
                  Equal per Good Shirt
                </option>
                <option value="SIZE_WEIGHTED">Size-Weighted</option>
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Accessories Issued (Summary)</Label>
              <Input
                placeholder="e.g. 600 white buttons, woven neck labels, fusible"
                value={accessoriesSummary}
                onChange={(e) => setAccessoriesSummary(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Stitching Instructions</Label>
              <Input
                placeholder="e.g. Double-stitch placket, French cuff, packed polybag"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Internal Notes (Optional)</Label>
            <Textarea
              rows={2}
              placeholder="Fabric roll lot numbers, transport auto details..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {/* Live Batch Estimate Summary */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#69B6E6]/40 bg-[#EAF5FC]/60 p-3.5 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[#718096]">Planned Shirts</p>
              <p className="mt-0.5 text-sm font-bold text-[#243447]">
                {totalPlannedShirts} pcs
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Fabric Issued</p>
              <p className="mt-0.5 text-sm font-bold text-[#243447]">
                {formatNumber(materialEstimate.totalFabricQty)} m
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Est. Stitching</p>
              <p className="mt-0.5 text-sm font-bold text-[#2787C9]">
                {formatPaiseINR(materialEstimate.stitchPaise)}
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Est. Batch Cost</p>
              <p className="mt-0.5 text-sm font-bold text-[#243447]">
                {formatPaiseINR(materialEstimate.estTotalCostPaise)}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submittingMode !== null}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={submittingMode !== null}
            onClick={() => void handleSave("DRAFT")}
          >
            <Save className="h-4 w-4" />
            {submittingMode === "DRAFT"
              ? "Saving Draft..."
              : isEditingDraft
                ? "Update Draft"
                : "Save Draft"}
          </Button>
          <Button
            type="button"
            disabled={submittingMode !== null}
            onClick={() => void handleSave("DISPATCHED")}
          >
            <Send className="h-4 w-4" />
            {submittingMode === "DISPATCHED"
              ? "Dispatching..."
              : "Dispatch & Issue Material"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
