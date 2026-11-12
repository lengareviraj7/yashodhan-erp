"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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
import { calculateFabricPurchaseSummaryPaise } from "@/lib/domain/product-pricing";
import {
  buildTaxSelectOptions,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import {
  formatNumber,
  formatPaiseINR,
  paiseToRupees,
  rupeesToPaise,
  toISODateInput,
} from "@/lib/format";
import type { FabricPurchaseDTO } from "@/services/purchase.service";

export interface PurchaseSupplierOption {
  _id: string;
  name: string;
  city: string;
  stateCode: string;
  outstandingPayablePaise: number;
}

export interface PurchaseMaterialOption {
  _id: string;
  code: string;
  name: string;
  color: string;
  unit: "METER" | "KG" | "PIECE";
  currentStock: number;
  avgCostPerUnitPaise: number;
  lastPurchaseRatePaise: number;
  gstRate: number;
}

interface PurchaseLineDraft {
  id: string;
  rawMaterialId: string;
  quantity: string;
  ratePerUnit: string;
  gstRate: string;
}

interface PurchaseFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyStateCode: string;
  taxCategories?: TaxCategoryConfig[];
  suppliers: PurchaseSupplierOption[];
  materials: PurchaseMaterialOption[];
  defaultSupplierId?: string;
  defaultRawMaterialId?: string;
  onCreated: (purchase: FabricPurchaseDTO) => Promise<void> | void;
}

function unitShort(unit: string): string {
  if (unit === "METER") return "m";
  if (unit === "KG") return "kg";
  return "pcs";
}

export function PurchaseFormDialog({
  open,
  onOpenChange,
  companyStateCode,
  taxCategories,
  suppliers,
  materials,
  defaultSupplierId,
  defaultRawMaterialId,
  onCreated,
}: PurchaseFormDialogProps) {
  const { toast } = useToast();

  const initialSupId =
    defaultSupplierId && suppliers.some((s) => s._id === defaultSupplierId)
      ? defaultSupplierId
      : (suppliers[0]?._id ?? "");

  const initialMat =
    (defaultRawMaterialId &&
      materials.find((m) => m._id === defaultRawMaterialId)) ||
    materials[0];

  const [supplierId, setSupplierId] = useState(initialSupId);
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => toISODateInput());

  const [lines, setLines] = useState<PurchaseLineDraft[]>(() => [
    {
      id: "line-1",
      rawMaterialId: initialMat?._id ?? "",
      quantity: "",
      ratePerUnit: initialMat
        ? String(
            paiseToRupees(
              initialMat.lastPurchaseRatePaise || initialMat.avgCostPerUnitPaise
            ) || ""
          )
        : "",
      gstRate: String(initialMat?.gstRate ?? 5),
    },
  ]);

  const [discount, setDiscount] = useState("0");
  const [otherCharges, setOtherCharges] = useState("0");
  const [otherChargesLabel, setOtherChargesLabel] = useState("");
  const [paymentMode, setPaymentMode] = useState<
    "CREDIT" | "BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE"
  >("CREDIT");
  const [paidAmount, setPaidAmount] = useState("0");
  const [paymentReferenceNo, setPaymentReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const selectedSupplier = suppliers.find((s) => s._id === supplierId);
  const isInterState =
    Boolean(selectedSupplier?.stateCode) &&
    selectedSupplier?.stateCode !== companyStateCode;

  const liveCalc = useMemo(() => {
    const validLines = lines
      .map((line) => {
        const qty = Number(line.quantity);
        const rate = Number(line.ratePerUnit || 0);
        const gst = Number(line.gstRate || 0);
        if (!line.rawMaterialId || !Number.isFinite(qty) || qty <= 0) {
          return null;
        }
        return {
          quantity: qty,
          ratePerUnitPaise: Math.max(0, rupeesToPaise(rate)),
          gstRate: Math.max(0, gst),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (validLines.length === 0) {
      return {
        itemsGrossPaise: 0,
        discountPaise: 0,
        subtotalTaxablePaise: 0,
        totalGstPaise: 0,
        otherChargesPaise: Math.max(0, rupeesToPaise(Number(otherCharges || 0))),
        roundOffPaise: 0,
        grandTotalPaise: 0,
        error: null as string | null,
      };
    }

    try {
      const discountPaise = Math.max(0, rupeesToPaise(Number(discount || 0)));
      const otherChargesPaise = Math.max(
        0,
        rupeesToPaise(Number(otherCharges || 0))
      );
      const summary = calculateFabricPurchaseSummaryPaise({
        items: validLines,
        discountPaise,
        otherChargesPaise,
        isInterState,
      });
      return {
        ...summary,
        error: null as string | null,
      };
    } catch (err) {
      return {
        itemsGrossPaise: 0,
        discountPaise: 0,
        subtotalTaxablePaise: 0,
        totalGstPaise: 0,
        otherChargesPaise: 0,
        roundOffPaise: 0,
        grandTotalPaise: 0,
        error: err instanceof Error ? err.message : "Invalid bill values",
      };
    }
  }, [lines, discount, otherCharges, isInterState]);

  const paidPaise = Math.max(0, rupeesToPaise(Number(paidAmount || 0)));
  const outstandingBillPaise = Math.max(
    0,
    liveCalc.grandTotalPaise - paidPaise
  );

  function addLine() {
    const unusedMat =
      materials.find((m) => !lines.some((l) => l.rawMaterialId === m._id)) ||
      materials[0];
    setLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${prev.length + 1}`,
        rawMaterialId: unusedMat?._id ?? "",
        quantity: "",
        ratePerUnit: unusedMat
          ? String(
              paiseToRupees(
                unusedMat.lastPurchaseRatePaise || unusedMat.avgCostPerUnitPaise
              ) || ""
            )
          : "",
        gstRate: String(unusedMat?.gstRate ?? 5),
      },
    ]);
  }

  function updateLine(
    id: string,
    patch: Partial<PurchaseLineDraft>,
    changeMaterial = false
  ) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, ...patch };
        if (changeMaterial && patch.rawMaterialId) {
          const mat = materials.find((m) => m._id === patch.rawMaterialId);
          if (mat) {
            next.gstRate = String(mat.gstRate ?? 5);
            const suggestedRate =
              mat.lastPurchaseRatePaise || mat.avgCostPerUnitPaise;
            if (suggestedRate > 0) {
              next.ratePerUnit = String(paiseToRupees(suggestedRate));
            }
          }
        }
        return next;
      })
    );
  }

  function removeLine(id: string) {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!supplierId) {
      toast({
        title: "Supplier required",
        description: "Select a fabric supplier first.",
        variant: "error",
      });
      return;
    }

    const preparedItems = [];
    for (let idx = 0; idx < lines.length; idx++) {
      const l = lines[idx];
      const qty = Number(l.quantity);
      const rate = Number(l.ratePerUnit);
      if (!l.rawMaterialId) {
        toast({
          title: `Select fabric on row #${idx + 1}`,
          variant: "error",
        });
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        toast({
          title: `Enter valid quantity on row #${idx + 1}`,
          variant: "error",
        });
        return;
      }
      if (!Number.isFinite(rate) || rate < 0) {
        toast({
          title: `Enter valid rate on row #${idx + 1}`,
          variant: "error",
        });
        return;
      }
      preparedItems.push({
        rawMaterialId: l.rawMaterialId,
        quantity: qty,
        ratePerUnit: rate,
        gstRate: Number(l.gstRate || 0),
      });
    }

    if (liveCalc.error) {
      toast({
        title: "Invalid purchase calculation",
        description: liveCalc.error,
        variant: "error",
      });
      return;
    }

    if (paidPaise > liveCalc.grandTotalPaise) {
      toast({
        title: "Paid amount too high",
        description: "Amount paid now cannot exceed total purchase amount.",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/raw-purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          supplierInvoiceNo: supplierInvoiceNo.trim(),
          purchaseDate,
          discount: Math.max(0, Number(discount || 0)),
          otherCharges: Math.max(0, Number(otherCharges || 0)),
          otherChargesLabel: otherChargesLabel.trim(),
          paymentMode:
            paidPaise > 0 && paymentMode === "CREDIT" ? "CASH" : paymentMode,
          paymentReferenceNo: paymentReferenceNo.trim(),
          paidAmount: Math.max(0, Number(paidAmount || 0)),
          notes: notes.trim(),
          items: preparedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Purchase could not be recorded",
          description: data.error || "Check bill details and try again.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onCreated(data.purchase as FabricPurchaseDTO);
      toast({
        title: "Fabric purchase recorded",
        description: `${data.purchase.purchaseNumber} saved (${formatPaiseINR(data.purchase.grandTotalPaise)}) — stock & supplier ledger updated.`,
        variant: "success",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>Record Fabric Purchase</DialogTitle>
            <Badge variant="default">Auto Bill #: PUR-YYYY-XXXX</Badge>
          </div>
          <DialogDescription>
            Creates inward stock movement, updates weighted average fabric cost, and posts to supplier ledger cleanly without double-counting.
          </DialogDescription>
        </DialogHeader>

        {suppliers.length === 0 || materials.length === 0 ? (
          <div className="rounded-xl border border-[#D99B32]/40 bg-[#FDF6E8] p-4 text-sm text-[#243447]">
            {suppliers.length === 0
              ? "No active Fabric Suppliers exist yet. Please add a Supplier before recording a fabric purchase."
              : "No active Raw Fabrics/Materials exist yet. Please create at least one Raw Material first."}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Step 1: Supplier, Supplier Invoice No, Date */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Supplier *</Label>
                <NativeSelect
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                >
                  {suppliers.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                      {s.city ? ` (${s.city})` : ""}
                    </option>
                  ))}
                </NativeSelect>
                {selectedSupplier && (
                  <p className="text-[11px] text-[#718096]">
                    Current Payable:{" "}
                    <span className="font-semibold text-[#243447]">
                      {formatPaiseINR(selectedSupplier.outstandingPayablePaise)}
                    </span>{" "}
                    • {isInterState ? "Inter-State (IGST)" : "Intra-State (CGST+SGST)"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Supplier Bill / Inv No.</Label>
                <Input
                  placeholder="e.g. STM/26-27/108"
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Purchase Date *</Label>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
            </div>

            {/* Step 2: Fabric Line Items */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Fabric Items ({lines.length})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addLine}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Fabric Line
                </Button>
              </div>

              <div className="space-y-2.5">
                {lines.map((line, index) => {
                  const mat = materials.find((m) => m._id === line.rawMaterialId);
                  const qty = Number(line.quantity || 0);
                  const rate = Number(line.ratePerUnit || 0);
                  const lineGrossPaise =
                    qty > 0 && rate >= 0
                      ? Math.round(qty * rupeesToPaise(rate))
                      : 0;
                  const shortU = mat ? unitShort(mat.unit) : "m";

                  return (
                    <div
                      key={line.id}
                      className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 space-y-2.5"
                    >
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                        <div className="flex-1 space-y-1">
                          <Label className="text-xs">
                            Fabric / Material #{index + 1} *
                          </Label>
                          <NativeSelect
                            value={line.rawMaterialId}
                            onChange={(e) =>
                              updateLine(
                                line.id,
                                { rawMaterialId: e.target.value },
                                true
                              )
                            }
                          >
                            {materials.map((m) => (
                              <option key={m._id} value={m._id}>
                                {m.code} — {m.name}
                                {m.color ? ` (${m.color})` : ""} • Avail:{" "}
                                {formatNumber(m.currentStock)}{" "}
                                {unitShort(m.unit)}
                              </option>
                            ))}
                          </NativeSelect>
                        </div>

                        {mat?.color && (
                          <Badge variant="outline" className="self-start sm:self-center">
                            {mat.color}
                          </Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:items-end">
                        <div className="space-y-1">
                          <Label className="text-xs">
                            Qty ({shortU}) *
                          </Label>
                          <Input
                            type="number"
                            min={0.01}
                            step="0.01"
                            placeholder="100"
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(line.id, { quantity: e.target.value })
                            }
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">
                            Rate / {shortU} (₹) *
                          </Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            placeholder="150"
                            value={line.ratePerUnit}
                            onChange={(e) =>
                              updateLine(line.id, {
                                ratePerUnit: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">GST Slab %</Label>
                          <NativeSelect
                            value={line.gstRate}
                            onChange={(e) =>
                              updateLine(line.id, { gstRate: e.target.value })
                            }
                          >
                            {buildTaxSelectOptions(
                              taxCategories,
                              Number(line.gstRate)
                            ).map((opt) => (
                              <option key={opt.code} value={String(opt.gstRate)}>
                                {opt.label}
                              </option>
                            ))}
                          </NativeSelect>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase text-[#718096]">
                              Gross
                            </p>
                            <p className="truncate text-xs font-bold tabular-nums text-[#243447]">
                              {formatPaiseINR(lineGrossPaise)}
                            </p>
                          </div>
                          {lines.length > 1 && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Remove fabric row"
                              onClick={() => removeLine(line.id)}
                            >
                              <Trash2 className="h-4 w-4 text-[#D9534F]" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Discount, Other Charges, Payment & Live Summary */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Discount (₹)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Other Charges (₹)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={otherCharges}
                      onChange={(e) => setOtherCharges(e.target.value)}
                    />
                  </div>
                </div>

                {Number(otherCharges || 0) > 0 && (
                  <div className="space-y-1.5">
                    <Label>Other Charges Label</Label>
                    <Input
                      placeholder="e.g. Freight / Transport / Hamali"
                      value={otherChargesLabel}
                      onChange={(e) => setOtherChargesLabel(e.target.value)}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Payment Mode</Label>
                    <NativeSelect
                      value={paymentMode}
                      onChange={(e) => {
                        const mode = e.target.value as typeof paymentMode;
                        setPaymentMode(mode);
                        if (mode === "CREDIT") {
                          setPaidAmount("0");
                        } else if (Number(paidAmount || 0) === 0 && liveCalc.grandTotalPaise > 0) {
                          setPaidAmount(
                            String(paiseToRupees(liveCalc.grandTotalPaise))
                          );
                        }
                      }}
                    >
                      <option value="CREDIT">Credit (Pay Later)</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="CASH">Cash</option>
                      <option value="CHEQUE">Cheque</option>
                    </NativeSelect>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Amount Paid Now (₹)</Label>
                      {liveCalc.grandTotalPaise > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (paymentMode === "CREDIT") {
                              setPaymentMode("CASH");
                            }
                            setPaidAmount(
                              String(paiseToRupees(liveCalc.grandTotalPaise))
                            );
                          }}
                          className="text-xs font-medium text-[#2787C9] hover:underline"
                        >
                          Pay Full
                        </button>
                      )}
                    </div>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={paidAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPaidAmount(val);
                        if (Number(val || 0) > 0 && paymentMode === "CREDIT") {
                          setPaymentMode("CASH");
                        }
                      }}
                    />
                  </div>
                </div>

                {paidPaise > 0 && (
                  <div className="space-y-1.5">
                    <Label>Payment Reference / UTR (Optional)</Label>
                    <Input
                      placeholder="UPI Ref / NEFT UTR / Cheque #"
                      value={paymentReferenceNo}
                      onChange={(e) => setPaymentReferenceNo(e.target.value)}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label>Remarks</Label>
                  <Input
                    placeholder="LR / Transport / Lot details / Remarks"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E4ECF2] bg-[#EAF5FC]/55 p-4 text-sm space-y-2 self-start">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2787C9]">
                  Purchase Summary
                </p>

                {liveCalc.error ? (
                  <p className="text-xs font-medium text-[#D9534F]">
                    {liveCalc.error}
                  </p>
                ) : (
                  <>
                    <div className="flex justify-between text-xs text-[#718096]">
                      <span>Fabric Gross Value</span>
                      <span className="tabular-nums text-[#243447]">
                        {formatPaiseINR(liveCalc.itemsGrossPaise)}
                      </span>
                    </div>
                    {liveCalc.discountPaise > 0 && (
                      <div className="flex justify-between text-xs text-[#229B70]">
                        <span>Discount</span>
                        <span className="tabular-nums">
                          - {formatPaiseINR(liveCalc.discountPaise)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs text-[#718096]">
                      <span>Net Taxable Subtotal</span>
                      <span className="tabular-nums text-[#243447]">
                        {formatPaiseINR(liveCalc.subtotalTaxablePaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-[#718096]">
                      <span>
                        {isInterState ? "IGST" : "CGST + SGST"}
                      </span>
                      <span className="tabular-nums text-[#243447]">
                        {formatPaiseINR(liveCalc.totalGstPaise)}
                      </span>
                    </div>
                    {liveCalc.otherChargesPaise > 0 && (
                      <div className="flex justify-between text-xs text-[#718096]">
                        <span>
                          Other Charges
                          {otherChargesLabel ? ` (${otherChargesLabel})` : ""}
                        </span>
                        <span className="tabular-nums text-[#243447]">
                          + {formatPaiseINR(liveCalc.otherChargesPaise)}
                        </span>
                      </div>
                    )}
                    {liveCalc.roundOffPaise !== 0 && (
                      <div className="flex justify-between text-xs text-[#718096]">
                        <span>Round Off</span>
                        <span className="tabular-nums">
                          {formatPaiseINR(liveCalc.roundOffPaise)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between border-t border-[#E4ECF2] pt-2 text-base font-bold text-[#243447]">
                      <span>Total Purchase Amount</span>
                      <span className="tabular-nums text-[#2787C9]">
                        {formatPaiseINR(liveCalc.grandTotalPaise)}
                      </span>
                    </div>

                    <div className="flex justify-between text-xs">
                      <span className="text-[#718096]">Amount Paid Now</span>
                      <span className="font-semibold tabular-nums text-[#229B70]">
                        {formatPaiseINR(paidPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold">
                      <span className="text-[#243447]">
                        Outstanding Supplier Amount
                      </span>
                      <span
                        className={`tabular-nums ${
                          outstandingBillPaise > 0
                            ? "text-[#D99B32]"
                            : "text-[#229B70]"
                        }`}
                      >
                        {formatPaiseINR(outstandingBillPaise)}
                      </span>
                    </div>

                    {selectedSupplier && (
                      <div className="mt-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs text-[#718096]">
                        Supplier Balance After Bill:{" "}
                        <span className="font-bold text-[#243447]">
                          {formatPaiseINR(
                            selectedSupplier.outstandingPayablePaise +
                              outstandingBillPaise
                          )}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting Purchase..." : "Save Fabric Purchase"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
