"use client";

import React, { useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatPaiseINR } from "@/lib/format";
import type { SalesInvoiceDTO } from "@/services/billing.service";

export interface RestorableInvoiceSummary {
  _id: string;
  invoiceNumber: string;
  customerName: string;
  invoiceDate: string;
  totalPieces: number;
  grandTotalPaise: number;
  paidAmountPaise: number;
  returnedAmountPaise?: number;
  paymentReceiptNumber?: string | null;
}

interface RestoreInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: RestorableInvoiceSummary | null;
  onRestored?: (updatedInvoice: SalesInvoiceDTO) => void;
}

export function RestoreInvoiceDialog(props: RestoreInvoiceDialogProps) {
  const { open, onOpenChange, invoice } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && invoice ? (
        <RestoreInvoiceForm key={invoice._id} {...props} invoice={invoice} />
      ) : null}
    </Dialog>
  );
}

function RestoreInvoiceForm({
  onOpenChange,
  invoice,
  onRestored,
}: Omit<RestoreInvoiceDialogProps, "invoice"> & {
  invoice: RestorableInvoiceSummary;
}) {
  const { toast } = useToast();
  const [reason, setReason] = useState("Test bill restored / cancelled");
  const [saving, setSaving] = useState(false);

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const cleanReason = reason.trim() || "Test bill restored / cancelled";
    if (cleanReason.length < 2) {
      toast({
        title: "Reason required",
        description: "Enter at least 2 characters for the audit log reason.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        `/api/billing/invoices/${encodeURIComponent(invoice._id)}/restore`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: cleanReason }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not restore bill",
          description: data.error || "Please review invoice status and returns.",
          variant: "error",
        });
        return;
      }

      toast({
        title: `Bill ${invoice.invoiceNumber} restored`,
        description: `Returned ${data.restoredPieces} shirt pc(s) back into inventory and updated ${invoice.customerName}'s ledger.`,
        variant: "success",
      });
      onOpenChange(false);
      onRestored?.(data.invoice as SalesInvoiceDTO);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-[#243447]">
          <RotateCcw className="h-4 w-4 text-[#D9534F]" />
          Restore / Cancel Bill {invoice.invoiceNumber}
        </DialogTitle>
        <DialogDescription>
          This reverses the bill, puts all sold shirts back into finished inventory, and clears the bill charges &amp; payment receipt from the customer ledger.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="space-y-2 rounded-xl border border-[#F5D6A3] bg-[#FFF8EB] p-3 text-xs text-[#243447]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div className="space-y-1">
              <p className="font-semibold">
                {invoice.customerName} • {formatDate(invoice.invoiceDate)}
              </p>
              <p className="tabular-nums text-[#556477]">
                Stock to restore:{" "}
                <strong className="text-[#166E4F]">
                  +{invoice.totalPieces} shirt pc(s)
                </strong>
              </p>
              <p className="tabular-nums text-[#556477]">
                Bill amount to reverse:{" "}
                <strong className="text-[#243447]">
                  {formatPaiseINR(invoice.grandTotalPaise)}
                </strong>
                {invoice.paidAmountPaise > 0
                  ? ` (Paid receipt ${invoice.paymentReceiptNumber || ""} ${formatPaiseINR(invoice.paidAmountPaise)} will also be reversed)`
                  : ""}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="restore-bill-reason" className="text-xs">
            Reason for Restoring Bill *
          </Label>
          <Input
            id="restore-bill-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Testing software / wrong entry"
          />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Keep Bill
          </Button>
          <Button type="submit" variant="destructive" disabled={saving}>
            {saving ? "Restoring Bill..." : "Confirm Restore Bill"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
