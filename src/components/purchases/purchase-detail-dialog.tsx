"use client";

import React from "react";
import Link from "next/link";
import { ExternalLink, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate, formatNumber, formatPaiseINR } from "@/lib/format";
import type { FabricPurchaseDTO } from "@/services/purchase.service";

interface PurchaseDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purchase: FabricPurchaseDTO | null;
}

export function PurchaseDetailDialog({
  open,
  onOpenChange,
  purchase,
}: PurchaseDetailDialogProps) {
  if (!purchase) return null;

  const grossItemsPaise = purchase.subtotalTaxablePaise + purchase.discountPaise;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-[#2787C9]" />
              {purchase.purchaseNumber}
            </DialogTitle>
            <StatusBadge status={purchase.paymentStatus} />
          </div>
          <DialogDescription>
            Purchased on {formatDate(purchase.purchaseDate)} from{" "}
            <span className="font-semibold text-[#243447]">
              {purchase.supplierName}
            </span>
            {purchase.supplierInvoiceNo
              ? ` • Supplier Bill: ${purchase.supplierInvoiceNo}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[#718096]">Tax Jurisdiction</p>
              <p className="mt-0.5 font-semibold text-[#243447]">
                {purchase.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST+SGST)"}
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Payment Mode</p>
              <p className="mt-0.5 font-semibold text-[#243447]">
                {purchase.paymentMode.replaceAll("_", " ")}
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Recorded By</p>
              <p className="mt-0.5 font-semibold text-[#243447]">
                {purchase.createdByName}
              </p>
            </div>
            <div>
              <p className="text-[#718096]">Bill Status</p>
              <p className="mt-0.5 font-semibold text-[#243447]">
                {purchase.status}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Purchased Fabrics / Materials ({purchase.items.length})
            </p>
            <div className="divide-y divide-[#E4ECF2] rounded-xl border border-[#E4ECF2]">
              {purchase.items.map((item, idx) => {
                const gstPaise =
                  item.cgstAmountPaise + item.sgstAmountPaise + item.igstAmountPaise;
                return (
                  <div
                    key={`${item.rawMaterialId}-${idx}`}
                    className="flex flex-col gap-1.5 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#243447]">
                          {item.materialName}
                        </span>
                        <Badge variant="outline">{item.code}</Badge>
                        {item.color && (
                          <Badge variant="secondary">{item.color}</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[#718096]">
                        {formatNumber(item.quantity)} {item.unit.toLowerCase()} ×{" "}
                        {formatPaiseINR(item.ratePerUnitPaise)} • GST{" "}
                        {item.gstRate}% ({formatPaiseINR(gstPaise)}) • HSN{" "}
                        {item.hsnCode}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="font-semibold tabular-nums text-[#243447]">
                        {formatPaiseINR(item.lineTotalPaise)}
                      </p>
                      <p className="text-[11px] text-[#718096]">
                        Net Taxable: {formatPaiseINR(item.taxableAmountPaise)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#E4ECF2] bg-[#EAF5FC]/45 p-4 text-sm space-y-1.5">
            <div className="flex justify-between text-xs text-[#718096]">
              <span>Items Gross Value</span>
              <span className="tabular-nums text-[#243447]">
                {formatPaiseINR(grossItemsPaise)}
              </span>
            </div>
            {purchase.discountPaise > 0 && (
              <div className="flex justify-between text-xs text-[#229B70]">
                <span>Discount</span>
                <span className="tabular-nums">
                  - {formatPaiseINR(purchase.discountPaise)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-xs text-[#718096]">
              <span>Net Taxable Value</span>
              <span className="tabular-nums text-[#243447]">
                {formatPaiseINR(purchase.subtotalTaxablePaise)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#718096]">
              <span>{purchase.isInterState ? "IGST" : "CGST + SGST"}</span>
              <span className="tabular-nums text-[#243447]">
                {formatPaiseINR(purchase.totalGstPaise)}
              </span>
            </div>
            {purchase.otherChargesPaise > 0 && (
              <div className="flex justify-between text-xs text-[#718096]">
                <span>
                  Other Charges
                  {purchase.otherChargesLabel
                    ? ` (${purchase.otherChargesLabel})`
                    : ""}
                </span>
                <span className="tabular-nums text-[#243447]">
                  + {formatPaiseINR(purchase.otherChargesPaise)}
                </span>
              </div>
            )}
            {purchase.roundOffPaise !== 0 && (
              <div className="flex justify-between text-xs text-[#718096]">
                <span>Round Off</span>
                <span className="tabular-nums">
                  {formatPaiseINR(purchase.roundOffPaise)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#E4ECF2] pt-2 text-base font-bold text-[#243447]">
              <span>Total Purchase Amount</span>
              <span className="tabular-nums text-[#2787C9]">
                {formatPaiseINR(purchase.grandTotalPaise)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[#718096]">Total Paid So Far</span>
              <span className="font-semibold tabular-nums text-[#229B70]">
                {formatPaiseINR(purchase.paidAmountPaise)}
              </span>
            </div>
            <div className="flex justify-between text-sm font-semibold">
              <span className="text-[#243447]">Outstanding Balance Due</span>
              <span
                className={`tabular-nums ${
                  purchase.balancePayablePaise > 0
                    ? "text-[#D99B32]"
                    : "text-[#229B70]"
                }`}
              >
                {formatPaiseINR(purchase.balancePayablePaise)}
              </span>
            </div>
          </div>

          {purchase.notes && (
            <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3.5 py-2.5 text-xs text-[#243447]">
              <span className="font-semibold text-[#718096]">Remarks: </span>
              {purchase.notes}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" asChild>
            <Link href={`/suppliers/${purchase.supplierId}`}>
              <ExternalLink className="h-4 w-4" />
              Open Supplier Ledger
            </Link>
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
