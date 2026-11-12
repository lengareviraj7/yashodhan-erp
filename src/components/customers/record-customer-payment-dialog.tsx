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
import type { CustomerPurchaseHistoryItemDTO } from "@/services/customer.service";
import type { ReceiptPaymentMode } from "@/models/PaymentReceipt";

interface RecordCustomerPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: {
    _id: string;
    shopName: string;
    outstandingBalancePaise: number;
  } | null;
  openInvoices: CustomerPurchaseHistoryItemDTO[];
  preselectedInvoiceId?: string;
  onRecorded: () => Promise<void> | void;
}

function RecordCustomerPaymentForm({
  onOpenChange,
  customer,
  openInvoices,
  preselectedInvoiceId,
  onRecorded,
}: {
  onOpenChange: (open: boolean) => void;
  customer: {
    _id: string;
    shopName: string;
    outstandingBalancePaise: number;
  };
  openInvoices: CustomerPurchaseHistoryItemDTO[];
  preselectedInvoiceId?: string;
  onRecorded: () => Promise<void> | void;
}) {
  const { toast } = useToast();

  const initialAllocMap = () => {
    const map: Record<string, string> = {};
    if (preselectedInvoiceId) {
      const inv = openInvoices.find((i) => i._id === preselectedInvoiceId);
      if (inv && inv.balanceDuePaise > 0) {
        map[inv._id] = String(paiseToRupees(inv.balanceDuePaise));
      }
    }
    return map;
  };

  const initialAmount = () => {
    if (preselectedInvoiceId) {
      const inv = openInvoices.find((i) => i._id === preselectedInvoiceId);
      if (inv && inv.balanceDuePaise > 0) {
        return String(paiseToRupees(inv.balanceDuePaise));
      }
    }
    if (customer.outstandingBalancePaise > 0) {
      return String(paiseToRupees(customer.outstandingBalancePaise));
    }
    return "";
  };

  const [receiptDate, setReceiptDate] = useState(() => toISODateInput());
  const [amount, setAmount] = useState(initialAmount);
  const [paymentMode, setPaymentMode] = useState<ReceiptPaymentMode>("CASH");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [allocMap, setAllocMap] =
    useState<Record<string, string>>(initialAllocMap);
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
    return sum;
  }, [allocMap]);

  function autoAllocateOldestFirst() {
    let remaining = amountPaise;
    if (remaining <= 0) {
      toast({
        title: "Enter received amount first",
        variant: "info",
      });
      return;
    }
    const nextMap: Record<string, string> = {};
    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, inv.balanceDuePaise);
      if (take > 0) {
        nextMap[inv._id] = String(paiseToRupees(take));
        remaining -= take;
      }
    }
    setAllocMap(nextMap);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (amountPaise <= 0) {
      toast({
        title: "Amount required",
        description: "Enter an amount received greater than ₹0.00.",
        variant: "error",
      });
      return;
    }

    if (totalAllocatedPaise > amountPaise) {
      toast({
        title: "Over-allocated payment",
        description: `Invoice allocations (${formatPaiseINR(totalAllocatedPaise)}) cannot exceed received amount (${formatPaiseINR(amountPaise)}).`,
        variant: "error",
      });
      return;
    }

    const allocations = Object.entries(allocMap)
      .map(([salesInvoiceId, val]) => ({
        salesInvoiceId,
        amount: Number(val || 0),
      }))
      .filter((row) => Number.isFinite(row.amount) && row.amount > 0);

    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customer._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptDate,
          amount: Number(amount),
          paymentMode,
          referenceNo: referenceNo.trim(),
          notes: notes.trim(),
          autoAllocateFifo: allocations.length === 0,
          allocations,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Payment receipt failed",
          description: data.error || "Unable to record payment receipt.",
          variant: "error",
        });
        return;
      }

      toast({
        title: "Payment receipt recorded",
        description: `${data.receipt.receiptNumber} • ${formatPaiseINR(data.receipt.amountPaise)} received from ${customer.shopName}`,
        variant: "success",
      });
      await onRecorded();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#69B6E6]/40 bg-[#EAF5FC]/70 px-3.5 py-2.5 text-xs">
        <span className="font-medium text-[#243447]">Current Outstanding</span>
        <span className="text-sm font-bold tabular-nums text-[#1B679D]">
          {formatPaiseINR(customer.outstandingBalancePaise)}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rcp-date">Receipt Date *</Label>
          <Input
            id="rcp-date"
            type="date"
            value={receiptDate}
            onChange={(e) => setReceiptDate(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rcp-amount">Amount Received (₹) *</Label>
          <Input
            id="rcp-amount"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rcp-mode">Payment Mode *</Label>
          <NativeSelect
            id="rcp-mode"
            value={paymentMode}
            onChange={(e) =>
              setPaymentMode(e.target.value as ReceiptPaymentMode)
            }
          >
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank Transfer (NEFT / IMPS)</option>
            <option value="CHEQUE">Cheque</option>
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="rcp-ref">Reference Number (UTR / UPI / Cheque)</Label>
          <Input
            id="rcp-ref"
            placeholder="e.g. UTR41234567890"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
        </div>
      </div>

      {openInvoices.length > 0 && (
        <div className="space-y-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#243447]">
                Allocate Against Pending Invoices
              </p>
              <p className="text-[11px] text-[#718096]">
                Leave blank to auto-allocate oldest bill first (FIFO).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={autoAllocateOldestFirst}
            >
              Auto-Fill FIFO
            </Button>
          </div>

          <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
            {openInvoices.map((inv) => (
              <div
                key={inv._id}
                className="flex flex-col gap-2 rounded-md border border-[#E4ECF2] bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-[#1B679D]">
                      {inv.invoiceNumber}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {formatDate(inv.invoiceDate)}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#718096]">
                    Bill: {formatPaiseINR(inv.grandTotalPaise)} • Pending:{" "}
                    <strong className="text-[#D99B32]">
                      {formatPaiseINR(inv.balanceDuePaise)}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 sm:w-40">
                  <Input
                    type="number"
                    min="0"
                    max={paiseToRupees(inv.balanceDuePaise)}
                    step="0.01"
                    placeholder="0.00"
                    value={allocMap[inv._id] ?? ""}
                    onChange={(e) =>
                      setAllocMap((prev) => ({
                        ...prev,
                        [inv._id]: e.target.value,
                      }))
                    }
                    className="h-9 text-right"
                    aria-label={`Allocate for ${inv.invoiceNumber}`}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9 px-2 text-xs text-[#2787C9]"
                    onClick={() =>
                      setAllocMap((prev) => ({
                        ...prev,
                        [inv._id]: String(paiseToRupees(inv.balanceDuePaise)),
                      }))
                    }
                  >
                    Full
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-1 text-xs">
            <span className="text-[#718096]">
              On-account / opening balance adjustment
            </span>
            <span className="font-semibold tabular-nums text-[#243447]">
              {formatPaiseINR(Math.max(0, amountPaise - totalAllocatedPaise))}
            </span>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="rcp-notes">Remarks (Optional)</Label>
        <Input
          id="rcp-notes"
          placeholder="Received by hand / PhonePe / settled in Vita trip"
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
        <Button type="submit" disabled={saving || amountPaise <= 0}>
          {saving ? "Recording..." : "Save Payment Receipt"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RecordCustomerPaymentDialog({
  open,
  onOpenChange,
  customer,
  openInvoices,
  preselectedInvoiceId,
  onRecorded,
}: RecordCustomerPaymentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Record Payment Receipt{customer ? ` — ${customer.shopName}` : ""}
          </DialogTitle>
          <DialogDescription>
            Record Cash, UPI, Bank Transfer, or Cheque received from this retailer and recalculate their running balance.
          </DialogDescription>
        </DialogHeader>

        {open && customer && (
          <RecordCustomerPaymentForm
            key={`${customer._id}-${preselectedInvoiceId ?? "general"}`}
            onOpenChange={onOpenChange}
            customer={customer}
            openInvoices={openInvoices}
            preselectedInvoiceId={preselectedInvoiceId}
            onRecorded={onRecorded}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
