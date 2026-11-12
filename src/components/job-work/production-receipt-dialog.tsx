"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, PackageCheck, RotateCcw } from "lucide-react";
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
import {
  calculateProductionBatchCostPaise,
  type ProductionAllocationMethod,
} from "@/lib/domain/product-pricing";
import {
  formatNumber,
  formatPaiseINR,
  paiseToRupees,
  rupeesToPaise,
  toISODateInput,
} from "@/lib/format";
import type {
  JobWorkOrderDTO,
  ProductionReceiptDTO,
} from "@/services/job-work.service";

interface ProductionReceiptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: JobWorkOrderDTO | null;
  onRecorded: (result: {
    order: JobWorkOrderDTO;
    receipt: ProductionReceiptDTO;
  }) => Promise<void> | void;
}

export function ProductionReceiptDialog({
  open,
  onOpenChange,
  order,
  onRecorded,
}: ProductionReceiptDialogProps) {
  const { toast } = useToast();

  const [receiptDate, setReceiptDate] = useState(() => toISODateInput());
  const [goodQtyMap, setGoodQtyMap] = useState<Record<string, string>>({});
  const [defectiveQtyMap, setDefectiveQtyMap] = useState<
    Record<string, string>
  >({});

  const [stitchingOverride, setStitchingOverride] = useState<string | null>(
    null
  );
  const [accessoriesCost, setAccessoriesCost] = useState("0");
  const [packagingCost, setPackagingCost] = useState("0");
  const [transportCost, setTransportCost] = useState("0");
  const [otherFinishingCost, setOtherFinishingCost] = useState("0");
  const [wastageQuantity, setWastageQuantity] = useState("0");
  const [wastageNotes, setWastageNotes] = useState("");
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, string>>({});
  const [allocationMethod, setAllocationMethod] =
    useState<ProductionAllocationMethod>(
      order?.costAllocationMethod ?? "EQUAL_PER_GOOD_SHIRT"
    );
  const [markCompletedOverride, setMarkCompletedOverride] = useState<
    boolean | null
  >(null);

  const [paidAmount, setPaidAmount] = useState("0");
  const [paymentMode, setPaymentMode] = useState<
    "CREDIT" | "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE"
  >("CREDIT");
  const [paymentReferenceNo, setPaymentReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const targetVariants = useMemo(
    () => order?.targetVariants ?? [],
    [order]
  );

  const parsedItems = useMemo(
    () =>
      targetVariants.map((tv) => ({
        productVariantId: tv.productVariantId,
        size: tv.size,
        sku: tv.sku,
        plannedQty: tv.plannedQty,
        prevGood: tv.receivedQty,
        prevDefective: tv.rejectedQty,
        acceptedQty: Math.max(
          0,
          Math.floor(Number(goodQtyMap[tv.productVariantId] || 0))
        ),
        rejectedQty: Math.max(
          0,
          Math.floor(Number(defectiveQtyMap[tv.productVariantId] || 0))
        ),
      })),
    [targetVariants, goodQtyMap, defectiveQtyMap]
  );

  const totals = useMemo(() => {
    let good = 0;
    let defective = 0;
    for (const row of parsedItems) {
      good += row.acceptedQty;
      defective += row.rejectedQty;
    }
    return { good, defective, total: good + defective };
  }, [parsedItems]);

  const autoStitchingRupees = useMemo(() => {
    if (!order) return 0;
    return (
      Math.round(
        totals.good * paiseToRupees(order.agreedStitchingRatePerPiecePaise) * 100
      ) / 100
    );
  }, [order, totals.good]);

  const effectiveStitchingRupees =
    stitchingOverride !== null
      ? Math.max(0, Number(stitchingOverride || 0))
      : autoStitchingRupees;

  const returnableMaterials = useMemo(() => {
    if (!order) return [];
    return order.rawMaterialsIssued.map((m) => ({
      ...m,
      remainingQty:
        Math.round(Math.max(0, m.quantityIssued - m.quantityReturned) * 100) /
        100,
    }));
  }, [order]);

  const shouldAutoComplete = useMemo(() => {
    if (!order) return false;
    const prevAccounted =
      order.totalReceivedPieces + order.totalRejectedPieces;
    return prevAccounted + totals.total >= order.totalPlannedPieces;
  }, [order, totals.total]);

  const isClosingBatch =
    markCompletedOverride !== null ? markCompletedOverride : shouldAutoComplete;

  const liveCostPreview = useMemo(() => {
    if (!order || totals.total <= 0) return null;

    let netBatchFabricPaise = 0;
    let netBatchTrimsPaise = 0;
    for (const m of returnableMaterials) {
      const enteredRet = Math.max(
        0,
        Math.min(m.remainingQty, Number(returnQtyMap[m.rawMaterialId] || 0))
      );
      const netQty = Math.max(
        0,
        m.quantityIssued - m.quantityReturned - enteredRet
      );
      const val = Math.round(netQty * m.costPerUnitPaise);
      if (m.materialType === "TRIM") {
        netBatchTrimsPaise += val;
      } else {
        netBatchFabricPaise += val;
      }
    }

    const unallocatedFabricPoolPaise = Math.max(
      0,
      netBatchFabricPaise - (order.allocatedFabricCostPaise || 0)
    );
    const unallocatedAccessoriesPoolPaise = Math.max(
      0,
      netBatchTrimsPaise +
        (order.accessoriesCostPaise || 0) -
        (order.allocatedAccessoriesCostPaise || 0)
    );

    const prevAccounted =
      order.totalReceivedPieces + order.totalRejectedPieces;
    const remainingPlannedPieces = Math.max(
      totals.good,
      order.totalPlannedPieces - prevAccounted
    );

    return calculateProductionBatchCostPaise({
      items: parsedItems
        .filter((i) => i.acceptedQty + i.rejectedQty > 0)
        .map((i) => ({
          productVariantId: i.productVariantId,
          size: i.size,
          acceptedQty: i.acceptedQty,
          rejectedQty: i.rejectedQty,
        })),
      unallocatedFabricPoolPaise,
      unallocatedAccessoriesPoolPaise,
      remainingPlannedPieces,
      isClosingBatch,
      receiptAccessoriesCostPaise: rupeesToPaise(
        Math.max(0, Number(accessoriesCost || 0))
      ),
      stitchingCostPaise: rupeesToPaise(effectiveStitchingRupees),
      packagingCostPaise: rupeesToPaise(Math.max(0, Number(packagingCost || 0))),
      transportCostPaise: rupeesToPaise(Math.max(0, Number(transportCost || 0))),
      otherFinishingCostPaise: rupeesToPaise(
        Math.max(0, Number(otherFinishingCost || 0))
      ),
      allocationMethod,
    });
  }, [
    order,
    totals.total,
    totals.good,
    returnableMaterials,
    returnQtyMap,
    parsedItems,
    isClosingBatch,
    accessoriesCost,
    effectiveStitchingRupees,
    packagingCost,
    transportCost,
    otherFinishingCost,
    allocationMethod,
  ]);

  if (!order) return null;

  function fillRemainingGood() {
    const next: Record<string, string> = {};
    for (const row of parsedItems) {
      const rem = Math.max(
        0,
        row.plannedQty - row.prevGood - row.prevDefective
      );
      if (rem > 0) next[row.productVariantId] = String(rem);
    }
    setGoodQtyMap(next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;

    const itemsPayload = parsedItems
      .filter((r) => r.acceptedQty + r.rejectedQty > 0)
      .map((r) => ({
        productVariantId: r.productVariantId,
        acceptedQty: r.acceptedQty,
        rejectedQty: r.rejectedQty,
      }));

    if (itemsPayload.length === 0) {
      toast({
        title: "Enter Received Shirts",
        description:
          "Enter at least 1 good or defective shirt quantity to record this receipt.",
        variant: "error",
      });
      return;
    }

    const unusedReturnsPayload: Array<{
      rawMaterialId: string;
      quantityReturned: number;
    }> = [];
    for (const m of returnableMaterials) {
      const q = Number(returnQtyMap[m.rawMaterialId] || 0);
      if (Number.isFinite(q) && q > 0) {
        if (q > m.remainingQty + 0.0001) {
          toast({
            title: "Return Exceeds Issued Balance",
            description: `${m.materialName} only has ${m.remainingQty} ${m.unit.toLowerCase()} remaining with the job worker.`,
            variant: "error",
          });
          return;
        }
        unusedReturnsPayload.push({
          rawMaterialId: m.rawMaterialId,
          quantityReturned: q,
        });
      }
    }

    const paidNum = Math.max(0, Number(paidAmount || 0));
    if (paidNum > effectiveStitchingRupees + 0.01) {
      toast({
        title: "Payout Exceeds Stitching Payable",
        description: `Paid amount cannot exceed stitching charges (₹${effectiveStitchingRupees.toFixed(2)}).`,
        variant: "error",
      });
      return;
    }
    if (paidNum > 0 && paymentMode === "CREDIT") {
      toast({
        title: "Select Payment Mode",
        description:
          "Choose Cash, UPI, Bank Transfer, or Cheque when recording an immediate payout.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/job-work/${order._id}/receipts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptDate,
          items: itemsPayload,
          stitchingCharges: effectiveStitchingRupees,
          accessoriesCost: Math.max(0, Number(accessoriesCost || 0)),
          packagingCost: Math.max(0, Number(packagingCost || 0)),
          transportCost: Math.max(0, Number(transportCost || 0)),
          otherFinishingCost: Math.max(0, Number(otherFinishingCost || 0)),
          wastageQuantity: Math.max(0, Number(wastageQuantity || 0)),
          wastageNotes: wastageNotes.trim(),
          unusedMaterialsReturned: unusedReturnsPayload,
          allocationMethod,
          paidAmount: paidNum,
          paymentMode,
          paymentReferenceNo: paymentReferenceNo.trim(),
          markCompleted: isClosingBatch,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Receipt failed",
          description: data.error || "Unable to post production receipt.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onRecorded({
        order: data.order as JobWorkOrderDTO,
        receipt: data.receipt as ProductionReceiptDTO,
      });
      toast({
        title: "Production Receipt Posted",
        description: `${data.receipt.receiptNumber} — ${data.receipt.totalAcceptedPieces} good shirts added to sellable stock.`,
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
            <PackageCheck className="h-5 w-5 text-[#229B70]" />
            Receive Production — {order.challanNumber}
          </DialogTitle>
          <DialogDescription>
            {order.jobWorkerName} • {order.styleCode} ({order.primaryColor}) •
            Received {order.totalReceivedPieces} good /{" "}
            {order.totalRejectedPieces} defective of {order.totalPlannedPieces}{" "}
            planned
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Received Date *</Label>
              <Input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Stitching Charges (₹) *</Label>
                {stitchingOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setStitchingOverride(null)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2787C9] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Auto (₹{autoStitchingRupees.toFixed(0)})
                  </button>
                )}
              </div>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={
                  stitchingOverride !== null
                    ? stitchingOverride
                    : String(autoStitchingRupees)
                }
                onChange={(e) => setStitchingOverride(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Cost Allocation Method</Label>
              <NativeSelect
                value={allocationMethod}
                onChange={(e) =>
                  setAllocationMethod(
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

          {/* Size-Wise Good vs Defective Entry */}
          <div className="space-y-2.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#243447]">
                  Size-Wise Good & Defective Quantities
                </p>
                <p className="text-[11px] text-[#718096]">
                  Only Good shirts enter sellable inventory; Defective pieces are
                  tracked separately.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={fillRemainingGood}
              >
                Fill Remaining Good
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {parsedItems.map((row) => {
                const rem = Math.max(
                  0,
                  row.plannedQty - row.prevGood - row.prevDefective
                );
                return (
                  <div
                    key={row.productVariantId}
                    className="rounded-lg border border-[#E4ECF2] bg-white p-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-sm font-bold text-[#243447]">
                          Size {row.size}
                        </span>
                        <p className="font-mono text-[10px] text-[#718096]">
                          {row.sku}
                        </p>
                      </div>
                      <Badge variant={rem > 0 ? "warning" : "success"}>
                        Bal: {rem}/{row.plannedQty}
                      </Badge>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-[#229B70]">
                          Good Qty
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          placeholder="0"
                          className="h-10 font-semibold"
                          aria-label={`Good quantity for size ${row.size}`}
                          value={goodQtyMap[row.productVariantId] ?? ""}
                          onChange={(e) =>
                            setGoodQtyMap((prev) => ({
                              ...prev,
                              [row.productVariantId]: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-[#D9534F]">
                          Defective
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          placeholder="0"
                          className="h-10 font-semibold"
                          aria-label={`Defective quantity for size ${row.size}`}
                          value={defectiveQtyMap[row.productVariantId] ?? ""}
                          onChange={(e) =>
                            setDefectiveQtyMap((prev) => ({
                              ...prev,
                              [row.productVariantId]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expenses & Wastage */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Packaging Cost (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={packagingCost}
                onChange={(e) => setPackagingCost(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Transport Cost (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={transportCost}
                onChange={(e) => setTransportCost(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Extra Accessories (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={accessoriesCost}
                onChange={(e) => setAccessoriesCost(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Finishing / Other (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={otherFinishingCost}
                onChange={(e) => setOtherFinishingCost(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Fabric Wastage Qty (m)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={wastageQuantity}
                onChange={(e) => setWastageQuantity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Wastage Notes (Optional)</Label>
              <Input
                placeholder="e.g. End-roll shrinkage or cutting scrap"
                value={wastageNotes}
                onChange={(e) => setWastageNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Unused Fabric / Material Returned */}
          {returnableMaterials.some((m) => m.remainingQty > 0) && (
            <div className="space-y-2 rounded-xl border border-[#E4ECF2] bg-white p-3.5">
              <div>
                <p className="text-xs font-semibold text-[#243447]">
                  Unused Fabric / Trims Returned to Warehouse
                </p>
                <p className="text-[11px] text-[#718096]">
                  Returned balance is immediately credited back into Raw
                  Material stock and excluded from shirt cost.
                </p>
              </div>
              <div className="space-y-2">
                {returnableMaterials
                  .filter((m) => m.remainingQty > 0)
                  .map((m) => (
                    <div
                      key={m.rawMaterialId}
                      className="flex flex-col gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-[#243447]">
                          {m.materialCode} — {m.materialName}
                        </p>
                        <p className="text-[#718096]">
                          Issued: {formatNumber(m.quantityIssued)} • Remaining
                          with worker:{" "}
                          <span className="font-semibold text-[#243447]">
                            {formatNumber(m.remainingQty)}{" "}
                            {m.unit.toLowerCase()}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 sm:w-44">
                        <Input
                          type="number"
                          min={0}
                          max={m.remainingQty}
                          step="0.01"
                          placeholder={`Return (${m.unit.toLowerCase()})`}
                          aria-label={`Return unused ${m.materialName}`}
                          value={returnQtyMap[m.rawMaterialId] ?? ""}
                          onChange={(e) =>
                            setReturnQtyMap((prev) => ({
                              ...prev,
                              [m.rawMaterialId]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Optional Immediate Payout to Job Worker */}
          <div className="space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
            <p className="text-xs font-semibold text-[#243447]">
              Job Worker Payment (Optional Immediate Payout)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Payment Mode</Label>
                <NativeSelect
                  value={paymentMode}
                  onChange={(e) =>
                    setPaymentMode(
                      e.target.value as
                        | "CREDIT"
                        | "CASH"
                        | "UPI"
                        | "BANK_TRANSFER"
                        | "CHEQUE"
                    )
                  }
                >
                  <option value="CREDIT">Credit (Post to Worker Ledger)</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label>Paid Now (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={paymentMode === "CREDIT"}
                  value={paymentMode === "CREDIT" ? "0" : paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>UTR / Ref No.</Label>
                <Input
                  placeholder="Optional reference"
                  disabled={paymentMode === "CREDIT"}
                  value={paymentReferenceNo}
                  onChange={(e) => setPaymentReferenceNo(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs">
                <input
                  type="checkbox"
                  checked={isClosingBatch}
                  onChange={(e) => setMarkCompletedOverride(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E4ECF2] text-[#2787C9]"
                />
                <span>
                  <span className="font-semibold text-[#243447]">
                    Mark Job Work Order Completed
                  </span>
                  <span className="block text-[11px] text-[#718096]">
                    Absorbs any remaining batch material pool into good shirts.
                  </span>
                </span>
              </label>

              <div className="space-y-1">
                <Input
                  placeholder="Receipt remarks (quality notes / challan ref)..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Live Manufacturing Cost Breakdown */}
          {liveCostPreview && (
            <div className="rounded-xl border border-[#69B6E6]/45 bg-[#EAF5FC]/60 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#243447]">
                  <CheckCircle2 className="h-4 w-4 text-[#229B70]" />
                  <span>
                    {liveCostPreview.totalAcceptedPieces} Good Shirts → Finished
                    Stock
                  </span>
                  {liveCostPreview.totalRejectedPieces > 0 && (
                    <Badge variant="danger">
                      {liveCostPreview.totalRejectedPieces} Defective (Excluded
                      from sellable)
                    </Badge>
                  )}
                </div>
                <span className="font-bold text-[#1B679D]">
                  Cost / Good Shirt:{" "}
                  {liveCostPreview.totalAcceptedPieces > 0
                    ? formatPaiseINR(
                        liveCostPreview.allocatedCostPerGoodShirtPaise
                      )
                    : "₹0.00"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[#69B6E6]/25 pt-2 sm:grid-cols-5">
                <div>
                  <p className="text-[#718096]">Net Fabric</p>
                  <p className="font-semibold text-[#243447]">
                    {formatPaiseINR(liveCostPreview.fabricConsumedCostPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Accessories</p>
                  <p className="font-semibold text-[#243447]">
                    {formatPaiseINR(liveCostPreview.totalAccessoriesCostPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Stitching</p>
                  <p className="font-semibold text-[#243447]">
                    {formatPaiseINR(liveCostPreview.stitchingCostPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Pack/Trans/Fin</p>
                  <p className="font-semibold text-[#243447]">
                    {formatPaiseINR(
                      liveCostPreview.packagingCostPaise +
                        liveCostPreview.transportCostPaise +
                        liveCostPreview.otherFinishingCostPaise
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[#718096]">Batch Total Cost</p>
                  <p className="font-bold text-[#2787C9]">
                    {formatPaiseINR(liveCostPreview.totalBatchCostPaise)}
                  </p>
                </div>
              </div>

              {liveCostPreview.totalAcceptedPieces === 0 && (
                <div className="flex items-center gap-1.5 text-[#D9534F]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Zero good shirts in this receipt — costs will not increase
                    sellable variant cost price.
                  </span>
                </div>
              )}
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
              {saving ? "Posting Receipt..." : "Post Production Receipt"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
