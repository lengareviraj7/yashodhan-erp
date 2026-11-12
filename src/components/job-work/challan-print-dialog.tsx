"use client";

import React from "react";
import { Printer, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import type { JobWorkOrderDTO } from "@/services/job-work.service";

export interface ChallanPartyInfo {
  name: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  city?: string;
  gstin?: string;
}

export interface ChallanCompanyInfo {
  companyName: string;
  address?: string;
  city?: string;
  state?: string;
  phone?: string;
  gstin?: string;
}

export function ChallanPrintDocument({
  order,
  jobWorker,
  company,
}: {
  order: JobWorkOrderDTO;
  jobWorker?: ChallanPartyInfo | null;
  company: ChallanCompanyInfo;
}) {
  const estStitchingPaise =
    order.totalPlannedPieces * order.agreedStitchingRatePerPiecePaise;

  return (
    <div className="print-container rounded-xl border border-[#E4ECF2] bg-white p-5 text-[#243447] sm:p-6">
      <div className="flex flex-col justify-between gap-4 border-b-2 border-[#2787C9] pb-4 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2787C9]">
            Job Work Delivery Challan
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#243447]">
            {company.companyName}
          </h2>
          <p className="mt-0.5 text-xs text-[#718096]">
            {[company.address, company.city, company.state]
              .filter(Boolean)
              .join(", ") || "Manufacturing & Wholesale Shirt Unit"}
          </p>
          <p className="mt-0.5 text-xs text-[#718096]">
            {company.phone ? `Tel: ${company.phone}` : ""}
            {company.phone && company.gstin ? " • " : ""}
            {company.gstin ? `GSTIN: ${company.gstin}` : ""}
          </p>
        </div>

        <div className="rounded-lg border border-[#E4ECF2] bg-[#EAF5FC]/55 px-3.5 py-2.5 text-xs sm:text-right">
          <p className="font-mono text-base font-bold text-[#1B679D]">
            {order.challanNumber}
          </p>
          <div className="mt-1">
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-1.5 text-[#718096]">
            Order Date:{" "}
            <span className="font-semibold text-[#243447]">
              {formatDate(order.orderDate)}
            </span>
          </p>
          {order.dispatchDate && (
            <p className="text-[#718096]">
              Dispatched:{" "}
              <span className="font-semibold text-[#243447]">
                {formatDate(order.dispatchDate)}
              </span>
            </p>
          )}
          {order.expectedReturnDate && (
            <p className="text-[#718096]">
              Due Back:{" "}
              <span className="font-semibold text-[#243447]">
                {formatDate(order.expectedReturnDate)}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
            Issued To Garment Unit / Job Worker
          </p>
          <p className="mt-1 text-sm font-bold text-[#243447]">
            {jobWorker?.name || order.jobWorkerName}
          </p>
          {jobWorker?.contactPerson && (
            <p className="mt-0.5 text-[#718096]">
              Attn: {jobWorker.contactPerson}
            </p>
          )}
          {(jobWorker?.address || jobWorker?.city) && (
            <p className="mt-0.5 text-[#718096]">
              {[jobWorker.address, jobWorker.city].filter(Boolean).join(", ")}
            </p>
          )}
          {(jobWorker?.phone || jobWorker?.gstin) && (
            <p className="mt-0.5 text-[#718096]">
              {jobWorker.phone ? `Mob: ${jobWorker.phone}` : ""}
              {jobWorker.phone && jobWorker.gstin ? " • " : ""}
              {jobWorker.gstin ? `GSTIN: ${jobWorker.gstin}` : ""}
            </p>
          )}
        </div>

        <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
            Production Batch Specification
          </p>
          <p className="mt-1 text-sm font-bold text-[#243447]">
            {order.styleCode} — {order.productName}
          </p>
          <p className="mt-0.5 text-[#243447]">
            Colour:{" "}
            <span className="font-semibold">
              {order.primaryColor || "Mixed"}
            </span>{" "}
            • Planned Output:{" "}
            <span className="font-semibold">
              {order.totalPlannedPieces} shirts
            </span>
          </p>
          <p className="mt-0.5 text-[#718096]">
            Agreed Stitching Rate:{" "}
            <span className="font-semibold text-[#243447]">
              {formatPaiseINR(order.agreedStitchingRatePerPiecePaise)} / shirt
            </span>{" "}
            (Est. {formatPaiseINR(estStitchingPaise)})
          </p>
          {order.accessoriesSummary && (
            <p className="mt-0.5 text-[#718096]">
              Accessories: {order.accessoriesSummary}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
          1. Raw Fabric & Trims Issued
        </p>
        <div className="overflow-x-auto rounded-lg border border-[#E4ECF2]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#EAF5FC]/70 text-[#243447]">
              <tr>
                <th className="px-3 py-2 font-semibold">Code</th>
                <th className="px-3 py-2 font-semibold">Material / Colour</th>
                <th className="px-3 py-2 text-right font-semibold">Issued Qty</th>
                <th className="px-3 py-2 text-right font-semibold">Returned</th>
                <th className="px-3 py-2 text-right font-semibold">Net Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF2]">
              {order.rawMaterialsIssued.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-3 text-center text-[#718096]"
                  >
                    No raw material issued yet (Draft batch).
                  </td>
                </tr>
              ) : (
                order.rawMaterialsIssued.map((m, idx) => (
                  <tr key={`${m.rawMaterialId}-${idx}`}>
                    <td className="px-3 py-2 font-mono font-semibold text-[#2787C9]">
                      {m.materialCode}
                    </td>
                    <td className="px-3 py-2">
                      {m.materialName}
                      {m.color ? ` (${m.color})` : ""}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {formatNumber(m.quantityIssued)} {m.unit.toLowerCase()}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#718096]">
                      {formatNumber(m.quantityReturned)} {m.unit.toLowerCase()}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">
                      {formatNumber(
                        Math.max(0, m.quantityIssued - m.quantityReturned)
                      )}{" "}
                      {m.unit.toLowerCase()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
          2. Size-Wise Shirt Stitching Plan
        </p>
        <div className="overflow-x-auto rounded-lg border border-[#E4ECF2]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAFC] text-[#243447]">
              <tr>
                <th className="px-3 py-2 font-semibold">Size</th>
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 text-right font-semibold">Planned</th>
                <th className="px-3 py-2 text-right font-semibold">Good Rec.</th>
                <th className="px-3 py-2 text-right font-semibold">Defective</th>
                <th className="px-3 py-2 text-right font-semibold">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF2]">
              {order.targetVariants.map((v) => {
                const bal = Math.max(
                  0,
                  v.plannedQty - v.receivedQty - v.rejectedQty
                );
                return (
                  <tr key={v.productVariantId}>
                    <td className="px-3 py-2 font-semibold">{v.size}</td>
                    <td className="px-3 py-2 font-mono text-[#718096]">
                      {v.sku}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {v.plannedQty}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#229B70]">
                      {v.receivedQty}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#D9534F]">
                      {v.rejectedQty}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">
                      {bal}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-[#F7FAFC] font-bold">
                <td colSpan={2} className="px-3 py-2">
                  Total Shirts
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {order.totalPlannedPieces}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-[#229B70]">
                  {order.totalReceivedPieces}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-[#D9534F]">
                  {order.totalRejectedPieces}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {Math.max(
                    0,
                    order.totalPlannedPieces -
                      order.totalReceivedPieces -
                      order.totalRejectedPieces
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {(order.instructions || order.notes) && (
        <div className="mt-4 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs space-y-1">
          {order.instructions && (
            <p>
              <span className="font-semibold text-[#718096]">
                Stitching Instructions:{" "}
              </span>
              {order.instructions}
            </p>
          )}
          {order.notes && (
            <p>
              <span className="font-semibold text-[#718096]">Remarks: </span>
              {order.notes}
            </p>
          )}
        </div>
      )}

      <div className="mt-8 grid grid-cols-2 gap-6 border-t border-dashed border-[#CBD5E1] pt-5 text-xs text-[#718096]">
        <div>
          <p className="font-semibold text-[#243447]">
            For {company.companyName}
          </p>
          <p className="mt-6 border-t border-[#E4ECF2] pt-1">
            Authorised Signatory & Dispatch By
          </p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-[#243447]">
            Received By ({order.jobWorkerName})
          </p>
          <p className="mt-6 border-t border-[#E4ECF2] pt-1">
            Garment Unit Signature & Date
          </p>
        </div>
      </div>
    </div>
  );
}

interface ChallanPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: JobWorkOrderDTO | null;
  jobWorker?: ChallanPartyInfo | null;
  company: ChallanCompanyInfo;
}

export function ChallanPrintDialog({
  open,
  onOpenChange,
  order,
  jobWorker,
  company,
}: ChallanPrintDialogProps) {
  if (!order) return null;

  function handlePrint() {
    document.body.classList.add("vf-printing-modal");
    const cleanup = () => {
      document.body.classList.remove("vf-printing-modal");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="vf-print-dialog-content max-w-3xl">
        <DialogHeader className="no-print">
          <DialogTitle className="flex items-center gap-2">
            <Scissors className="h-5 w-5 text-[#2787C9]" />
            Job Work Challan — {order.challanNumber}
          </DialogTitle>
          <DialogDescription>
            A4 print-ready challan for {order.jobWorkerName} (
            {order.totalPlannedPieces} planned shirts).
          </DialogDescription>
        </DialogHeader>

        <ChallanPrintDocument
          order={order}
          jobWorker={jobWorker}
          company={company}
        />

        <DialogFooter className="no-print">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button type="button" onClick={handlePrint}>
            <Printer className="h-4 w-4" />
            Print Challan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
