"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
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
import { formatNumber } from "@/lib/format";
import type { JobWorkOrderDTO } from "@/services/job-work.service";

interface JobWorkStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: JobWorkOrderDTO | null;
  targetStatus: "COMPLETED" | "CANCELLED";
  onUpdated: (order: JobWorkOrderDTO) => Promise<void> | void;
}

export function JobWorkStatusDialog({
  open,
  onOpenChange,
  order,
  targetStatus,
  onUpdated,
}: JobWorkStatusDialogProps) {
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!order) return null;

  const isCancel = targetStatus === "CANCELLED";
  const hasIssuedStockToReturn =
    isCancel &&
    order.status !== "DRAFT" &&
    order.rawMaterialsIssued.some(
      (m) => m.quantityIssued - m.quantityReturned > 0
    );

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/job-work/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: targetStatus,
          reason: reason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: isCancel ? "Cancellation blocked" : "Completion blocked",
          description: data.error || "Unable to update batch status.",
          variant: "error",
        });
        return;
      }

      onOpenChange(false);
      await onUpdated(data.order as JobWorkOrderDTO);
      toast({
        title: isCancel ? "Job Work Order Cancelled" : "Job Work Order Completed",
        description: `${order.challanNumber} updated to ${targetStatus}.`,
        variant: "success",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isCancel ? (
              <AlertTriangle className="h-5 w-5 text-[#D9534F]" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-[#229B70]" />
            )}
            {isCancel
              ? `Cancel ${order.challanNumber}?`
              : `Mark ${order.challanNumber} Completed?`}
          </DialogTitle>
          <DialogDescription>
            {order.jobWorkerName} • {order.styleCode} ({order.primaryColor})
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-4">
          {isCancel ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE]/60 p-3 text-xs text-[#243447]">
                {hasIssuedStockToReturn ? (
                  <>
                    <p className="font-semibold text-[#D9534F]">
                      Issued raw materials will be restored automatically:
                    </p>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {order.rawMaterialsIssued.map((m) => {
                        const rem = Math.max(
                          0,
                          m.quantityIssued - m.quantityReturned
                        );
                        if (rem <= 0) return null;
                        return (
                          <li key={m.rawMaterialId}>
                            {m.materialName}: +{formatNumber(rem)}{" "}
                            {m.unit.toLowerCase()}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <p>
                    This draft batch will be marked Cancelled. No stock
                    movements will be created.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Cancellation Reason (Optional)</Label>
                <Input
                  placeholder="e.g. Tailoring capacity unavailable / design changed"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-[#229B70]/30 bg-[#ECF8F3]/70 p-3 text-xs text-[#243447]">
              Closing batch with {order.totalReceivedPieces} good and{" "}
              {order.totalRejectedPieces} defective shirts received out of{" "}
              {order.totalPlannedPieces} planned.
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Keep Order
            </Button>
            <Button
              type="submit"
              variant={isCancel ? "destructive" : "default"}
              disabled={submitting}
            >
              {submitting
                ? "Updating..."
                : isCancel
                  ? "Confirm Cancel"
                  : "Mark Completed"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
