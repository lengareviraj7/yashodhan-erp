"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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
  formatDate,
  formatPaiseINR,
  paiseToRupees,
  rupeesToPaise,
  toISODateInput,
} from "@/lib/format";
import type { FabricPurchaseDTO } from "@/services/purchase.service";
import type { ProductionReceiptDTO } from "@/services/job-work.service";

interface RecordSupplierPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: {
    _id: string;
    name: string;
    outstandingPayablePaise: number;
  } | null;
  openPurchases: FabricPurchaseDTO[];
  openReceipts?: ProductionReceiptDTO[];
  preselectedPurchaseId?: string;
  preselectedReceiptId?: string;
  onRecorded: () => Promise<void> | void;
}

export function RecordSupplierPaymentDialog({
  open,
  onOpenChange,
  supplier,
  openPurchases,
  openReceipts = [],
  preselectedPurchaseId,
  preselectedReceiptId,
  onRecorded,
}: RecordSupplierPaymentDialogProps) {
  const { toast } = useToast();

  const initialAllocations = () => {
    const map: Record<string, string> = {};
    if (preselectedPurchaseId) {
      const target = openPurchases.find((p) => p._id === preselectedPurchaseId);
      if (target && target.balancePayablePaise > 0) {
        map[target._id] = String(paiseToRupees(target.balancePayablePaise));
      }
    }
    return map;
  };

  const initialReceiptAllocations = () => {
    const map: Record<string, string> = {};
    if (preselectedReceiptId) {
      const target = openReceipts.find((r) => r._id === preselectedReceiptId);
      if (target && target.balancePayablePaise > 0) {
        map[target._id] = String(paiseToRupees(target.balancePayablePaise));
      }
    }
    return map;
  };

  const initialAmount = () => {
    if (preselectedPurchaseId) {
      const target = openPurchases.find((p) => p._id === preselectedPurchaseId);
      if (target && target.balancePayablePaise > 0) {
        return String(paiseToRupees(target.balancePayablePaise));
      }
    }
    if (preselectedReceiptId) {
      const target = openReceipts.find((r) => r._id === preselectedReceiptId);
      if (target && target.balancePayablePaise > 0) {
        return String(paiseToRupees(target.balancePayablePaise));
      }
    }
    if (supplier && supplier.outstandingPayablePaise > 0) {
      return String(paiseToRupees(supplier.outstandingPayablePaise));
    }
    return "";
  };

  const [paymentDate, setPaymentDate] = useState(() => toISODateInput());
  const [amount, setAmount] = useState(initialAmount);
  const [paymentMode, setPaymentMode] = useState<
    "BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE"
  >("BANK_TRANSFER");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [allocMap, setAllocMap] =
    useState<Record<string, string>>(initialAllocations);
  const [receiptAllocMap, setReceiptAllocMap] = useState<
    Record<string, string>
  >(initialReceiptAllocations);
  const [saving, setSaving] = useState(false);

  const amountPaise = useMemo(() => {
    const n = Number(amount || 0);
    return Number.isFinite(n) && n > 0 ? rupeesToPaise(n) : 0;
  }, [amount]);

  const totalAllocatedPaise = useMemo(() => {
    let sum = 0;
    for (const val of Object.values(allocMap)) {
      const n = Number(val || 0);
      if (Number.isFinite(n) && n > 0) {
        sum += rupeesToPaise(n);
      }
    }
    for (const val of Object.values(receiptAllocMap)) {
      const n = Number(val || 0);
      if (Number.isFinite(n) && n > 0) {
        sum += rupeesToPaise(n);
      }
    }
    return sum;
  }, [allocMap, receiptAllocMap]);

  if (!supplier) return null;

  function autoAllocateOldestFirst() {
    let remaining = amountPaise;
    if (remaining <= 0) {
      toast({
        title: "Enter payment amount first",
        variant: "info",
      });
      return;
    }
    const nextPurMap: Record<string, string> = {};
    for (const pur of openPurchases) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, pur.balancePayablePaise);
      if (take > 0) {
        nextPurMap[pur._id] = String(paiseToRupees(take));
        remaining -= take;
      }
    }
    const nextRecMap: Record<string, string> = {};
    for (const rec of openReceipts) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, rec.balancePayablePaise);
      if (take > 0) {
        nextRecMap[rec._id] = String(paiseToRupees(take));
        remaining -= take;
      }
    }
    setAllocMap(nextPurMap);
    setReceiptAllocMap(nextRecMap);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplier) return;

    if (amountPaise <= 0) {
      toast({
        title: "Enter a valid amount",
        description: "Payment amount must be greater than ₹0.00.",
        variant: "error",
      });
      return;
    }

    const allocations: Array<{ fabricPurchaseId: string; amount: number }> = [];
    for (const bill of openPurchases) {
      const val = Number(allocMap[bill._id] || 0);
      if (Number.isFinite(val) && val > 0) {
        const valPaise = rupeesToPaise(val);
        if (valPaise > bill.balancePayablePaise) {
          toast({
            title: "Allocation exceeds bill due",
            description: `${bill.purchaseNumber} only has ${formatPaiseINR(bill.balancePayablePaise)} due.`,
            variant: "error",
          });
          return;
        }
        allocations.push({ fabricPurchaseId: bill._id, amount: val });
      }
    }

    const productionAllocations: Array<{
      productionReceiptId: string;
      amount: number;
    }> = [];
    for (const rec of openReceipts) {
      const val = Number(receiptAllocMap[rec._id] || 0);
      if (Number.isFinite(val) && val > 0) {
        const valPaise = rupeesToPaise(val);
        if (valPaise > rec.balancePayablePaise) {
          toast({
            title: "Allocation exceeds stitching due",
            description: `${rec.receiptNumber} only has ${formatPaiseINR(rec.balancePayablePaise)} due.`,
            variant: "error",
          });
          return;
        }
        productionAllocations.push({
          productionReceiptId: rec._id,
          amount: val,
        });
      }
    }

    if (totalAllocatedPaise > amountPaise) {
      toast({
        title: "Allocations exceed payment",
        description: `Total allocated bills (${formatPaiseINR(totalAllocatedPaise)}) cannot exceed payment amount (${formatPaiseINR(amountPaise)}).`,
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/suppliers/${supplier._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate,
          amount: Number(amount),
          paymentMode,
          referenceNo: referenceNo.trim(),
          notes: notes.trim(),
          allocations,
          productionAllocations,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Payment failed",
          description: data.error || "Unable to record supplier payment.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onRecorded();
      toast({
        title: "Payment recorded",
        description: `${data.payment.paymentNumber} — ${formatPaiseINR(data.payment.amountPaise)} paid to ${supplier.name}`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  const hasOpenBills = openPurchases.length > 0 || openReceipts.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Record Party Payment</DialogTitle>
          <DialogDescription>
            {supplier.name} • Current Outstanding Payable:{" "}
            <span className="font-semibold text-[#243447]">
              {formatPaiseINR(supplier.outstandingPayablePaise)}
            </span>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Payment Date *</Label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Amount Paid (₹) *</Label>
                {supplier.outstandingPayablePaise > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmount(
                        String(paiseToRupees(supplier.outstandingPayablePaise))
                      )
                    }
                    className="text-xs font-medium text-[#2787C9] hover:underline"
                  >
                    Fill Full Due
                  </button>
                )}
              </div>
              <Input
                type="number"
                min={0.01}
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Payment Mode *</Label>
              <NativeSelect
                value={paymentMode}
                onChange={(e) =>
                  setPaymentMode(
                    e.target.value as
                      | "BANK_TRANSFER"
                      | "UPI"
                      | "CASH"
                      | "CHEQUE"
                  )
                }
              >
                <option value="BANK_TRANSFER">Bank Transfer (NEFT / RTGS)</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>UTR / Cheque / Ref No.</Label>
              <Input
                placeholder="Optional transaction reference"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
              />
            </div>
          </div>

          {hasOpenBills && (
            <div className="space-y-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#243447]">
                    Allocate Against Open Bills / Stitching Receipts (Optional)
                  </p>
                  <p className="text-[11px] text-[#718096]">
                    Prevents double-counting by settling exact purchase or job-work dues.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={autoAllocateOldestFirst}
                >
                  Auto-Allocate Oldest
                </Button>
              </div>

              <div className="max-h-52 space-y-2 overflow-y-auto vf-scroll pr-1">
                {openPurchases.map((bill) => (
                  <div
                    key={bill._id}
                    className="flex flex-col gap-2 rounded-lg border border-[#E4ECF2] bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#2787C9]">
                          {bill.purchaseNumber}
                        </span>
                        <Badge variant="secondary">Purchase</Badge>
                        <Badge variant="warning">
                          Due: {formatPaiseINR(bill.balancePayablePaise)}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#718096]">
                        {formatDate(bill.purchaseDate)}
                        {bill.supplierInvoiceNo
                          ? ` • Bill #${bill.supplierInvoiceNo}`
                          : ""}{" "}
                        • Total {formatPaiseINR(bill.grandTotalPaise)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 sm:w-40">
                      <Input
                        type="number"
                        min={0}
                        max={paiseToRupees(bill.balancePayablePaise)}
                        step="0.01"
                        placeholder="0.00"
                        value={allocMap[bill._id] ?? ""}
                        onChange={(e) =>
                          setAllocMap((prev) => ({
                            ...prev,
                            [bill._id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}

                {openReceipts.map((rec) => (
                  <div
                    key={rec._id}
                    className="flex flex-col gap-2 rounded-lg border border-[#E4ECF2] bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#2787C9]">
                          {rec.receiptNumber}
                        </span>
                        <Badge variant="default">Stitching</Badge>
                        <Badge variant="warning">
                          Due: {formatPaiseINR(rec.balancePayablePaise)}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#718096]">
                        {formatDate(rec.receiptDate)} • Challan{" "}
                        {rec.challanNumber} • {rec.totalAcceptedPieces} good pcs •
                        Total {formatPaiseINR(rec.totalPayablePaise)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 sm:w-40">
                      <Input
                        type="number"
                        min={0}
                        max={paiseToRupees(rec.balancePayablePaise)}
                        step="0.01"
                        placeholder="0.00"
                        value={receiptAllocMap[rec._id] ?? ""}
                        onChange={(e) =>
                          setReceiptAllocMap((prev) => ({
                            ...prev,
                            [rec._id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4ECF2] pt-2 text-xs">
                <span className="text-[#718096]">
                  Allocated:{" "}
                  <span className="font-semibold text-[#243447]">
                    {formatPaiseINR(totalAllocatedPaise)}
                  </span>
                </span>
                <span className="text-[#718096]">
                  On-Account / Unallocated:{" "}
                  <span className="font-semibold text-[#2787C9]">
                    {formatPaiseINR(Math.max(0, amountPaise - totalAllocatedPaise))}
                  </span>
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Remarks / Notes</Label>
            <Input
              placeholder="e.g. RTGS settlement for stitching / fabric bills"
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
              {saving ? "Recording..." : "Save Payment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
