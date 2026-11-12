"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Edit3,
  Layers,
  PackageCheck,
  Play,
  Printer,
  Scissors,
  Send,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveDataView,
  type DataColumn,
} from "@/components/shared/responsive-data-view";
import {
  JobWorkFormDialog,
  type JobWorkMaterialOption,
  type JobWorkProductOption,
  type JobWorkWorkerOption,
} from "@/components/job-work/job-work-form-dialog";
import { ProductionReceiptDialog } from "@/components/job-work/production-receipt-dialog";
import { JobWorkStatusDialog } from "@/components/job-work/job-work-status-dialog";
import {
  ChallanPrintDocument,
  type ChallanCompanyInfo,
  type ChallanPartyInfo,
} from "@/components/job-work/challan-print-dialog";
import { formatDate, formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type {
  JobWorkOrderDTO,
  ProductionReceiptDTO,
} from "@/services/job-work.service";

interface MovementRow {
  _id: string;
  itemType: string;
  stockBucket: string;
  skuLabel: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  unit: string;
  unitCostPaise: number;
  totalValuePaise: number;
  referenceNumber: string;
  notes: string;
  createdByName: string;
  createdAt: string;
}

interface JobWorkDetailClientProps {
  userRole: UserRole;
  initialOrder: JobWorkOrderDTO;
  initialReceipts: ProductionReceiptDTO[];
  initialMovements: MovementRow[];
  jobWorker: ChallanPartyInfo | null;
  company: ChallanCompanyInfo;
  preferredSizes: string[];
  jobWorkers: JobWorkWorkerOption[];
  products: JobWorkProductOption[];
  rawMaterials: JobWorkMaterialOption[];
}

export function JobWorkDetailClient({
  userRole,
  initialOrder,
  initialReceipts,
  initialMovements,
  jobWorker,
  company,
  preferredSizes,
  jobWorkers,
  products,
  rawMaterials: initialMaterials,
}: JobWorkDetailClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "jobWork:manage");

  const [order, setOrder] = useState<JobWorkOrderDTO>(initialOrder);
  const [receipts, setReceipts] =
    useState<ProductionReceiptDTO[]>(initialReceipts);
  const [movements, setMovements] = useState<MovementRow[]>(initialMovements);
  const [materials, setMaterials] =
    useState<JobWorkMaterialOption[]>(initialMaterials);

  const [editOpen, setEditOpen] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveKey, setReceiveKey] = useState(0);
  const [statusDialog, setStatusDialog] = useState<{
    targetStatus: "COMPLETED" | "CANCELLED";
    key: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function reloadDetail() {
    const [detRes, matRes] = await Promise.all([
      fetch(`/api/job-work/${order._id}`),
      fetch("/api/raw-materials"),
    ]);
    if (detRes.ok) {
      const data = await detRes.json();
      setOrder(data.order);
      setReceipts(data.receipts || []);
      setMovements(data.stockMovements || []);
    }
    if (matRes.ok) {
      const matData = await matRes.json();
      setMaterials(
        (matData.materials || []).filter(
          (m: { isActive: boolean }) => m.isActive
        )
      );
    }
  }

  async function handleQuickDispatch() {
    if (order.rawMaterialsIssued.length === 0) {
      setEditKey((k) => k + 1);
      setEditOpen(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/job-work/${order._id}/dispatch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Dispatch failed",
          description: data.error || "Check raw material balances.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Challan Dispatched",
        description: `${data.order.challanNumber} issued to ${data.order.jobWorkerName}.`,
        variant: "success",
      });
      await reloadDetail();
    } finally {
      setBusy(false);
    }
  }

  async function handleStartProduction() {
    setBusy(true);
    try {
      const res = await fetch(`/api/job-work/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Update failed",
          description: data.error || "Unable to update status.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Marked In Production",
        description: `${order.challanNumber} moved to stitching.`,
        variant: "success",
      });
      await reloadDetail();
    } finally {
      setBusy(false);
    }
  }

  const canReceive =
    canManage &&
    (order.status === "ISSUED" ||
      order.status === "IN_PROGRESS" ||
      order.status === "PARTIAL_RECEIVED");
  const canComplete =
    canManage &&
    (order.status === "ISSUED" ||
      order.status === "IN_PROGRESS" ||
      order.status === "PARTIAL_RECEIVED") &&
    order.totalReceivedPieces + order.totalRejectedPieces > 0;
  const canCancel =
    canManage &&
    order.status !== "COMPLETED" &&
    order.status !== "CANCELLED" &&
    receipts.length === 0 &&
    order.totalReceivedPieces + order.totalRejectedPieces === 0;

  const avgCostPerGoodShirtPaise =
    order.totalReceivedPieces > 0
      ? Math.round(
          order.totalBatchProductionCostPaise / order.totalReceivedPieces
        )
      : 0;

  const balanceShirts = Math.max(
    0,
    order.totalPlannedPieces -
      order.totalReceivedPieces -
      order.totalRejectedPieces
  );

  const movementColumns: DataColumn<MovementRow>[] = [
    {
      id: "time",
      header: "Date",
      cell: (m) => (
        <span className="text-xs text-[#718096]">
          {formatDate(m.createdAt)}
        </span>
      ),
    },
    {
      id: "type",
      header: "Movement",
      cell: (m) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{m.movementType.replaceAll("_", " ")}</Badge>
          {m.stockBucket === "DEFECTIVE" && (
            <Badge variant="danger">DEFECTIVE</Badge>
          )}
        </div>
      ),
    },
    {
      id: "sku",
      header: "Item / SKU",
      cell: (m) => (
        <span className="font-mono text-xs font-semibold text-[#243447]">
          {m.skuLabel}
        </span>
      ),
    },
    {
      id: "delta",
      header: "Qty Delta",
      align: "right",
      cell: (m) => (
        <span
          className={`font-semibold tabular-nums ${
            m.quantityDelta > 0 ? "text-[#229B70]" : "text-[#D9534F]"
          }`}
        >
          {m.quantityDelta > 0 ? "+" : ""}
          {formatNumber(m.quantityDelta)} {m.unit.toLowerCase()}
        </span>
      ),
    },
    {
      id: "bal",
      header: "Stock After",
      align: "right",
      cell: (m) => `${formatNumber(m.balanceAfter)} ${m.unit.toLowerCase()}`,
    },
    {
      id: "notes",
      header: "Notes",
      cell: (m) => <span className="text-xs text-[#718096]">{m.notes}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Screen Interactive View */}
      <div className="no-print space-y-5">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/job-work">
              <ArrowLeft className="h-4 w-4" />
              Back to Job Work
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/suppliers/${order.jobWorkerId}`}>
              Open Worker Ledger
            </Link>
          </Button>
        </div>

        <PageHeader
          title={order.challanNumber}
          description={`${order.styleCode} — ${order.productName} (${order.primaryColor}) • ${order.jobWorkerName}`}
          badge={<StatusBadge status={order.status} />}
          actions={
            <>
              {canManage && order.status === "DRAFT" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditKey((k) => k + 1);
                      setEditOpen(true);
                    }}
                  >
                    <Edit3 className="h-4 w-4" />
                    Edit Draft
                  </Button>
                  <Button disabled={busy} onClick={() => void handleQuickDispatch()}>
                    <Send className="h-4 w-4" />
                    Dispatch & Issue Material
                  </Button>
                </>
              )}
              {canManage && order.status === "ISSUED" && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleStartProduction()}
                >
                  <Play className="h-4 w-4" />
                  Mark In Production
                </Button>
              )}
              {canReceive && (
                <Button
                  onClick={() => {
                    setReceiveKey((k) => k + 1);
                    setReceiveOpen(true);
                  }}
                >
                  <PackageCheck className="h-4 w-4" />
                  Record Production Receipt
                </Button>
              )}
              {canComplete && (
                <Button
                  variant="outline"
                  onClick={() =>
                    setStatusDialog((prev) => ({
                      targetStatus: "COMPLETED",
                      key: (prev?.key ?? 0) + 1,
                    }))
                  }
                >
                  <CheckCircle2 className="h-4 w-4 text-[#229B70]" />
                  Complete Batch
                </Button>
              )}
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print Challan
              </Button>
              {canCancel && (
                <Button
                  variant="outline"
                  onClick={() =>
                    setStatusDialog((prev) => ({
                      targetStatus: "CANCELLED",
                      key: (prev?.key ?? 0) + 1,
                    }))
                  }
                >
                  <XCircle className="h-4 w-4 text-[#D9534F]" />
                  Cancel
                </Button>
              )}
            </>
          }
        />

        {order.status === "CANCELLED" && (
          <Card className="border-[#D9534F]/35 bg-[#FDEEEE]/60">
            <CardContent className="flex items-center gap-2.5 p-3.5 text-xs text-[#243447]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D9534F]" />
              <span>
                This batch was cancelled
                {order.cancelReason ? `: ${order.cancelReason}` : "."}
              </span>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <StatCard
            title="Shirts Progress"
            value={`${order.totalReceivedPieces} / ${order.totalPlannedPieces}`}
            subtitle={
              order.totalRejectedPieces > 0
                ? `${order.totalRejectedPieces} defective • ${balanceShirts} pending`
                : `${balanceShirts} pcs pending`
            }
            icon={Scissors}
            tone="sky"
          />
          <StatCard
            title="Net Fabric Used"
            value={`${formatNumber(order.netConsumedFabricQty)} m`}
            subtitle={`Issued ${formatNumber(order.totalIssuedFabricQty)} m • Ret ${formatNumber(order.totalReturnedFabricQty)} m`}
            icon={Layers}
            tone="neutral"
          />
          <StatCard
            title="Stitching Billed"
            value={formatPaiseINR(order.totalStitchingBilledPaise)}
            subtitle={`Rate ${formatPaiseINR(order.agreedStitchingRatePerPiecePaise)}/pc`}
            icon={CreditCard}
            tone="warning"
          />
          <StatCard
            title="Batch Cost / Good Shirt"
            value={
              order.totalReceivedPieces > 0
                ? formatPaiseINR(avgCostPerGoodShirtPaise)
                : "Pending"
            }
            subtitle={`Total Mfg. ${formatPaiseINR(order.totalBatchProductionCostPaise)}`}
            icon={CheckCircle2}
            tone="success"
          />
        </div>

        <Tabs defaultValue="sizes">
          <TabsList>
            <TabsTrigger value="sizes">
              Sizes & Materials
            </TabsTrigger>
            <TabsTrigger value="receipts">
              Production Receipts ({receipts.length})
            </TabsTrigger>
            <TabsTrigger value="movements">
              Stock Trail ({movements.length})
            </TabsTrigger>
            <TabsTrigger value="challan">Challan Preview</TabsTrigger>
          </TabsList>

          <TabsContent value="sizes" className="mt-4 space-y-4">
            <Card>
              <CardContent className="space-y-3 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Size-Wise Target vs Received Shirts
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {order.targetVariants.map((v) => {
                    const rem = Math.max(
                      0,
                      v.plannedQty - v.receivedQty - v.rejectedQty
                    );
                    return (
                      <div
                        key={v.productVariantId}
                        className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[#243447]">
                            {v.size}
                          </span>
                          <Badge variant={rem === 0 ? "success" : "warning"}>
                            {rem === 0 ? "Done" : `Bal ${rem}`}
                          </Badge>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-[#718096]">
                          {v.sku}
                        </p>
                        <div className="mt-2 space-y-0.5">
                          <div className="flex justify-between">
                            <span className="text-[#718096]">Planned</span>
                            <span className="font-semibold">{v.plannedQty}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#229B70]">Good</span>
                            <span className="font-semibold text-[#229B70]">
                              {v.receivedQty}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#D9534F]">Defective</span>
                            <span className="font-semibold text-[#D9534F]">
                              {v.rejectedQty}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Raw Materials Issued & Returned
                </p>
                {order.rawMaterialsIssued.length === 0 ? (
                  <p className="text-xs text-[#718096]">
                    No raw material assigned yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E4ECF2] rounded-lg border border-[#E4ECF2]">
                    {order.rawMaterialsIssued.map((m, idx) => (
                      <div
                        key={`${m.rawMaterialId}-${idx}`}
                        className="flex flex-col gap-1.5 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-semibold text-[#243447]">
                            {m.materialCode} — {m.materialName}
                          </p>
                          <p className="text-[#718096]">
                            Avg Cost: {formatPaiseINR(m.costPerUnitPaise)}/
                            {m.unit.toLowerCase()} • Issued Value:{" "}
                            {formatPaiseINR(m.totalCostPaise)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-3 tabular-nums">
                          <span>
                            Issued:{" "}
                            <strong>
                              {formatNumber(m.quantityIssued)}{" "}
                              {m.unit.toLowerCase()}
                            </strong>
                          </span>
                          <span className="text-[#229B70]">
                            Returned:{" "}
                            <strong>
                              {formatNumber(m.quantityReturned)}{" "}
                              {m.unit.toLowerCase()}
                            </strong>
                          </span>
                          <span className="text-[#2787C9]">
                            Net:{" "}
                            <strong>
                              {formatNumber(
                                Math.max(0, m.quantityIssued - m.quantityReturned)
                              )}{" "}
                              {m.unit.toLowerCase()}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="receipts" className="mt-4 space-y-3">
            {receipts.length === 0 ? (
              <EmptyState
                icon={<PackageCheck className="h-5 w-5" />}
                title="No production receipts posted yet"
                description="Use Record Production Receipt as finished shirts return from stitching."
              />
            ) : (
              receipts.map((rec) => (
                <Card key={rec._id}>
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-bold text-[#2787C9]">
                          {rec.receiptNumber}
                        </p>
                        <p className="text-[#718096]">
                          Received {formatDate(rec.receiptDate)} • By{" "}
                          {rec.createdByName}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="success">
                          {rec.totalAcceptedPieces} good
                        </Badge>
                        {rec.totalRejectedPieces > 0 && (
                          <Badge variant="danger">
                            {rec.totalRejectedPieces} defective
                          </Badge>
                        )}
                        <StatusBadge status={rec.paymentStatus} />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {rec.items.map((it) => (
                        <div
                          key={it.productVariantId}
                          className="rounded-md border border-[#E4ECF2] bg-[#F7FAFC] px-2.5 py-1.5"
                        >
                          <span className="font-bold text-[#243447]">
                            {it.size}:
                          </span>{" "}
                          <span className="text-[#229B70] font-semibold">
                            {it.acceptedQty} good
                          </span>
                          {it.rejectedQty > 0 && (
                            <span className="text-[#D9534F]">
                              {" "}
                              / {it.rejectedQty} def
                            </span>
                          )}
                          {it.acceptedQty > 0 && (
                            <span className="text-[#718096]">
                              {" "}
                              (@ {formatPaiseINR(it.unitCostPaise)})
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4ECF2] bg-[#EAF5FC]/45 p-3 sm:grid-cols-6">
                      <div>
                        <p className="text-[#718096]">Fabric</p>
                        <p className="font-semibold">
                          {formatPaiseINR(rec.fabricConsumedCostPaise, false)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Accessories</p>
                        <p className="font-semibold">
                          {formatPaiseINR(rec.accessoriesCostPaise, false)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Stitching</p>
                        <p className="font-semibold">
                          {formatPaiseINR(rec.stitchingChargePaise, false)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Overheads</p>
                        <p className="font-semibold">
                          {formatPaiseINR(
                            rec.packagingCostPaise +
                              rec.transportCostPaise +
                              rec.otherFinishingCostPaise,
                            false
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Batch Total</p>
                        <p className="font-bold text-[#243447]">
                          {formatPaiseINR(rec.totalBatchCostPaise)}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-[#718096]">Cost / Good Shirt</p>
                        <p className="font-bold text-[#2787C9]">
                          {rec.totalAcceptedPieces > 0
                            ? formatPaiseINR(rec.allocatedCostPerGoodShirtPaise)
                            : "—"}
                        </p>
                      </div>
                    </div>

                    {(rec.unusedMaterialsReturned.length > 0 ||
                      rec.wastageQuantity > 0 ||
                      rec.notes) && (
                      <div className="space-y-1 text-[#718096]">
                        {rec.unusedMaterialsReturned.length > 0 && (
                          <p className="text-[#229B70]">
                            Unused Returned:{" "}
                            {rec.unusedMaterialsReturned
                              .map(
                                (u) =>
                                  `${u.materialName} (${formatNumber(u.quantityReturned)} ${u.unit.toLowerCase()})`
                              )
                              .join(", ")}
                          </p>
                        )}
                        {rec.wastageQuantity > 0 && (
                          <p>
                            Wastage: {formatNumber(rec.wastageQuantity)} m
                            {rec.wastageNotes ? ` — ${rec.wastageNotes}` : ""}
                          </p>
                        )}
                        {rec.notes && <p>Notes: {rec.notes}</p>}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="movements" className="mt-4">
            <ResponsiveDataView
              data={movements}
              columns={movementColumns}
              keyExtractor={(m) => m._id}
              emptyState={
                <EmptyState
                  icon={<Layers className="h-5 w-5" />}
                  title="No stock movements yet"
                  description="Dispatching raw fabric and posting shirt receipts automatically record movement logs here."
                />
              }
              renderMobileCard={(m) => (
                <Card>
                  <CardContent className="space-y-1.5 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#243447]">
                        {m.skuLabel}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          m.quantityDelta > 0
                            ? "text-[#229B70]"
                            : "text-[#D9534F]"
                        }`}
                      >
                        {m.quantityDelta > 0 ? "+" : ""}
                        {formatNumber(m.quantityDelta)} {m.unit.toLowerCase()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">
                        {m.movementType.replaceAll("_", " ")}
                      </Badge>
                      {m.stockBucket === "DEFECTIVE" && (
                        <Badge variant="danger">DEFECTIVE</Badge>
                      )}
                      <span className="text-[#718096]">
                        After: {formatNumber(m.balanceAfter)}{" "}
                        {m.unit.toLowerCase()}
                      </span>
                    </div>
                    <p className="text-[#718096]">{m.notes}</p>
                  </CardContent>
                </Card>
              )}
            />
          </TabsContent>

          <TabsContent value="challan" className="mt-4">
            <ChallanPrintDocument
              order={order}
              jobWorker={jobWorker}
              company={company}
            />
          </TabsContent>
        </Tabs>

        <JobWorkFormDialog
          key={`${order._id}-edit-${editKey}`}
          open={editOpen}
          onOpenChange={setEditOpen}
          editingOrder={order}
          jobWorkers={jobWorkers}
          products={products}
          rawMaterials={materials}
          preferredSizes={preferredSizes}
          onSaved={() => reloadDetail()}
        />

        <ProductionReceiptDialog
          key={`${order._id}-rec-${receiveKey}`}
          open={receiveOpen}
          onOpenChange={setReceiveOpen}
          order={order}
          onRecorded={() => reloadDetail()}
        />

        {statusDialog && (
          <JobWorkStatusDialog
            key={`${order._id}-st-${statusDialog.key}`}
            open={Boolean(statusDialog)}
            onOpenChange={(open) => {
              if (!open) setStatusDialog(null);
            }}
            order={order}
            targetStatus={statusDialog.targetStatus}
            onUpdated={() => reloadDetail()}
          />
        )}
      </div>

      {/* Print-Only A4 Challan */}
      <div className="hidden print-only">
        <ChallanPrintDocument
          order={order}
          jobWorker={jobWorker}
          company={company}
        />
      </div>
    </div>
  );
}
