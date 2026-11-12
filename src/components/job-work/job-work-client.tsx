"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  PackageCheck,
  Play,
  Plus,
  Printer,
  Scissors,
  Send,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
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
import {
  ChallanPrintDialog,
  type ChallanCompanyInfo,
} from "@/components/job-work/challan-print-dialog";
import { JobWorkStatusDialog } from "@/components/job-work/job-work-status-dialog";
import { SupplierFormDialog } from "@/components/suppliers/supplier-form-dialog";
import { RecordSupplierPaymentDialog } from "@/components/suppliers/record-supplier-payment-dialog";
import { formatDate, formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type {
  JobWorkOrderDTO,
  JobWorkReportDTO,
  JobWorkerSummaryDTO,
  ProductionReceiptDTO,
} from "@/services/job-work.service";
import type { SupplierDTO } from "@/services/supplier.service";
import type { FabricPurchaseDTO } from "@/services/purchase.service";

interface JobWorkClientProps {
  userRole: UserRole;
  company: ChallanCompanyInfo;
  preferredSizes: string[];
  initialOrders: JobWorkOrderDTO[];
  initialReceipts: ProductionReceiptDTO[];
  initialJobWorkers: JobWorkerSummaryDTO[];
  initialReport: JobWorkReportDTO;
  products: JobWorkProductOption[];
  rawMaterials: JobWorkMaterialOption[];
  initialOpenCreate?: boolean;
  defaultJobWorkerId?: string;
}

function toSupplierDTO(w: JobWorkerSummaryDTO): SupplierDTO {
  return {
    _id: w._id,
    name: w.name,
    partyType: w.partyType,
    contactPerson: w.contactPerson,
    phone: w.phone,
    email: "",
    city: w.city,
    address: w.address,
    gstin: w.gstin,
    stateCode: w.stateCode,
    defaultStitchingRatePaise: w.defaultStitchingRatePaise,
    openingBalancePaise: w.openingBalancePaise,
    totalBilledPaise: w.totalBilledPaise,
    totalPaidPaise: w.totalPaidPaise,
    outstandingPayablePaise: w.outstandingPayablePaise,
    notes: w.notes,
    isActive: w.isActive,
    createdAt: "",
  };
}

export function JobWorkClient({
  userRole,
  company,
  preferredSizes,
  initialOrders,
  initialReceipts,
  initialJobWorkers,
  initialReport,
  products: initialProducts,
  rawMaterials: initialMaterials,
  initialOpenCreate = false,
  defaultJobWorkerId,
}: JobWorkClientProps) {
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "jobWork:manage");
  const canManageSuppliers = hasPermission(userRole, "suppliers:manage");

  const [orders, setOrders] = useState<JobWorkOrderDTO[]>(initialOrders);
  const [receipts, setReceipts] =
    useState<ProductionReceiptDTO[]>(initialReceipts);
  const [jobWorkers, setJobWorkers] =
    useState<JobWorkerSummaryDTO[]>(initialJobWorkers);
  const [report, setReport] = useState<JobWorkReportDTO>(initialReport);
  const [products, setProducts] =
    useState<JobWorkProductOption[]>(initialProducts);
  const [rawMaterials, setRawMaterials] =
    useState<JobWorkMaterialOption[]>(initialMaterials);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [workerFilter, setWorkerFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);

  // Modals
  const [formOpen, setFormOpen] = useState(initialOpenCreate && canManage);
  const [formKey, setFormKey] = useState(0);
  const [editingOrder, setEditingOrder] = useState<JobWorkOrderDTO | null>(
    null
  );

  const [receiptOrder, setReceiptOrder] = useState<JobWorkOrderDTO | null>(
    null
  );
  const [receiptKey, setReceiptKey] = useState(0);

  const [printOrder, setPrintOrder] = useState<JobWorkOrderDTO | null>(null);

  const [statusDialogState, setStatusDialogState] = useState<{
    order: JobWorkOrderDTO;
    targetStatus: "COMPLETED" | "CANCELLED";
    key: number;
  } | null>(null);

  const [workerFormOpen, setWorkerFormOpen] = useState(false);
  const [workerFormKey, setWorkerFormKey] = useState(0);
  const [editingWorker, setEditingWorker] = useState<SupplierDTO | null>(null);

  const [payState, setPayState] = useState<{
    supplier: {
      _id: string;
      name: string;
      outstandingPayablePaise: number;
    };
    openPurchases: FabricPurchaseDTO[];
    openReceipts: ProductionReceiptDTO[];
    preselectedReceiptId?: string;
    key: number;
  } | null>(null);

  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const activeWorkersForForm: JobWorkWorkerOption[] = useMemo(
    () =>
      jobWorkers
        .filter((w) => w.isActive)
        .map((w) => ({
          _id: w._id,
          name: w.name,
          city: w.city,
          phone: w.phone,
          defaultStitchingRatePaise: w.defaultStitchingRatePaise,
        })),
    [jobWorkers]
  );

  async function refreshDashboard(
    nextFrom = fromDate,
    nextTo = toDate,
    nextWorker = workerFilter
  ) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);
      if (nextWorker && nextWorker !== "ALL") qs.set("jobWorkerId", nextWorker);

      const [jwRes, matRes, prodRes] = await Promise.all([
        fetch(`/api/job-work?${qs.toString()}`),
        fetch("/api/raw-materials"),
        fetch("/api/products"),
      ]);

      if (jwRes.ok) {
        const jwData = await jwRes.json();
        setOrders(jwData.orders || []);
        setReceipts(jwData.receipts || []);
        setJobWorkers(jwData.jobWorkers || []);
        if (jwData.report) setReport(jwData.report);
      }
      if (matRes.ok) {
        const matData = await matRes.json();
        const activeMats = (matData.materials || []).filter(
          (m: { isActive: boolean }) => m.isActive
        );
        setRawMaterials(activeMats);
      }
      if (prodRes.ok) {
        const prodData = await prodRes.json();
        const activeProds = (prodData.products || []).filter(
          (p: { status: string }) => p.status === "ACTIVE"
        );
        setProducts(activeProds);
      }
    } finally {
      setLoading(false);
    }
  }

  async function quickDispatchDraft(order: JobWorkOrderDTO) {
    if (order.rawMaterialsIssued.length === 0) {
      openEditDraft(order);
      return;
    }
    setBusyActionId(order._id);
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
          description:
            data.error || "Check raw material balances before dispatching.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Material Issued & Dispatched",
        description: `${data.order.challanNumber} sent to ${data.order.jobWorkerName}.`,
        variant: "success",
      });
      await refreshDashboard();
    } finally {
      setBusyActionId(null);
    }
  }

  async function quickMarkInProduction(order: JobWorkOrderDTO) {
    setBusyActionId(order._id);
    try {
      const res = await fetch(`/api/job-work/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Status update failed",
          description: data.error || "Unable to mark batch in production.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Batch Marked In Production",
        description: `${data.order.challanNumber} is now in stitching.`,
        variant: "success",
      });
      await refreshDashboard();
    } finally {
      setBusyActionId(null);
    }
  }

  async function openPaymentModal(
    workerId: string,
    workerName: string,
    outstandingPayablePaise: number,
    preselectedReceiptId?: string
  ) {
    setBusyActionId(workerId);
    try {
      const res = await fetch(`/api/suppliers/${workerId}/payments`);
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not load worker bills",
          description: data.error || "Please try again.",
          variant: "error",
        });
        return;
      }
      setPayState((prev) => ({
        supplier: {
          _id: workerId,
          name: workerName,
          outstandingPayablePaise,
        },
        openPurchases: data.openPurchases || [],
        openReceipts: data.openReceipts || [],
        preselectedReceiptId,
        key: (prev?.key ?? 0) + 1,
      }));
    } finally {
      setBusyActionId(null);
    }
  }

  function openCreateOrder() {
    setEditingOrder(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEditDraft(order: JobWorkOrderDTO) {
    setEditingOrder(order);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openReceiveModal(order: JobWorkOrderDTO) {
    setReceiptOrder(order);
    setReceiptKey((k) => k + 1);
  }

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (workerFilter !== "ALL" && o.jobWorkerId !== workerFilter) return false;
      if (!q) return true;
      return (
        o.challanNumber.toLowerCase().includes(q) ||
        o.jobWorkerName.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.styleCode.toLowerCase().includes(q) ||
        o.primaryColor.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, workerFilter]);

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (workerFilter !== "ALL" && r.jobWorkerId !== workerFilter) return false;
      if (!q) return true;
      return (
        r.receiptNumber.toLowerCase().includes(q) ||
        r.challanNumber.toLowerCase().includes(q) ||
        r.jobWorkerName.toLowerCase().includes(q)
      );
    });
  }, [receipts, search, workerFilter]);

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobWorkers.filter((w) => {
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.contactPerson.toLowerCase().includes(q) ||
        w.city.toLowerCase().includes(q) ||
        w.phone.toLowerCase().includes(q)
      );
    });
  }, [jobWorkers, search]);

  const orderColumns: DataColumn<JobWorkOrderDTO>[] = [
    {
      id: "challan",
      header: "Order / Challan",
      cell: (o) => (
        <div>
          <Link
            href={`/job-work/${o._id}`}
            className="font-mono text-xs font-semibold text-[#2787C9] hover:underline"
          >
            {o.challanNumber}
          </Link>
          <p className="mt-0.5 text-[11px] text-[#718096]">
            {formatDate(o.orderDate)}
            {o.expectedReturnDate
              ? ` • Due ${formatDate(o.expectedReturnDate)}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      id: "worker",
      header: "Job Worker",
      cell: (o) => (
        <Link
          href={`/suppliers/${o.jobWorkerId}`}
          className="text-xs font-medium text-[#243447] hover:text-[#2787C9] hover:underline"
        >
          {o.jobWorkerName}
        </Link>
      ),
    },
    {
      id: "product",
      header: "Design & Colour",
      cell: (o) => (
        <div className="text-xs">
          <p className="font-semibold text-[#243447]">
            {o.styleCode} — {o.productName}
          </p>
          <p className="text-[#718096]">
            {o.primaryColor} • {formatPaiseINR(o.agreedStitchingRatePerPiecePaise)}
            /pc
          </p>
        </div>
      ),
    },
    {
      id: "fabric",
      header: "Fabric Issued",
      align: "right",
      cell: (o) => (
        <div className="text-xs tabular-nums">
          <p className="font-semibold text-[#243447]">
            {formatNumber(o.totalIssuedFabricQty)} m
          </p>
          {o.totalReturnedFabricQty > 0 && (
            <p className="text-[11px] text-[#229B70]">
              Ret: {formatNumber(o.totalReturnedFabricQty)} m
            </p>
          )}
        </div>
      ),
    },
    {
      id: "progress",
      header: "Shirts Output",
      align: "right",
      cell: (o) => {
        const pct =
          o.totalPlannedPieces > 0
            ? Math.min(
                100,
                Math.round(
                  ((o.totalReceivedPieces + o.totalRejectedPieces) /
                    o.totalPlannedPieces) *
                    100
                )
              )
            : 0;
        return (
          <div className="min-w-28 text-right text-xs">
            <p className="font-semibold tabular-nums text-[#243447]">
              <span className="text-[#229B70]">{o.totalReceivedPieces}</span> /{" "}
              {o.totalPlannedPieces} good
            </p>
            {o.totalRejectedPieces > 0 && (
              <p className="text-[11px] font-medium text-[#D9534F]">
                +{o.totalRejectedPieces} defective
              </p>
            )}
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E4ECF2]">
              <div
                className="h-full rounded-full bg-[#2787C9]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      id: "status",
      header: "Status",
      cell: (o) => <StatusBadge status={o.status} />,
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (o) => {
        const canReceive =
          canManage &&
          (o.status === "ISSUED" ||
            o.status === "IN_PROGRESS" ||
            o.status === "PARTIAL_RECEIVED");
        const canCancel =
          canManage &&
          o.status !== "COMPLETED" &&
          o.status !== "CANCELLED" &&
          o.totalReceivedPieces + o.totalRejectedPieces === 0;
        return (
          <div className="flex flex-wrap items-center justify-end gap-1">
            {canManage && o.status === "DRAFT" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDraft(o)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  disabled={busyActionId === o._id}
                  onClick={() => void quickDispatchDraft(o)}
                >
                  <Send className="h-3.5 w-3.5" />
                  Dispatch
                </Button>
              </>
            )}
            {canManage && o.status === "ISSUED" && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyActionId === o._id}
                onClick={() => void quickMarkInProduction(o)}
              >
                <Play className="h-3.5 w-3.5" />
                Start
              </Button>
            )}
            {canReceive && (
              <Button size="sm" onClick={() => openReceiveModal(o)}>
                <PackageCheck className="h-3.5 w-3.5" />
                Receive
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              aria-label={`Print challan ${o.challanNumber}`}
              onClick={() => setPrintOrder(o)}
            >
              <Printer className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Open ${o.challanNumber}`}
              asChild
            >
              <Link href={`/job-work/${o._id}`}>
                <Eye className="h-3.5 w-3.5" />
              </Link>
            </Button>
            {canCancel && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Cancel ${o.challanNumber}`}
                onClick={() =>
                  setStatusDialogState((prev) => ({
                    order: o,
                    targetStatus: "CANCELLED",
                    key: (prev?.key ?? 0) + 1,
                  }))
                }
              >
                <XCircle className="h-3.5 w-3.5 text-[#D9534F]" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const receiptColumns: DataColumn<ProductionReceiptDTO>[] = [
    {
      id: "recNo",
      header: "Receipt #",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#2787C9]">
            {r.receiptNumber}
          </p>
          <p className="text-[11px] text-[#718096]">
            {formatDate(r.receiptDate)}
          </p>
        </div>
      ),
    },
    {
      id: "challan",
      header: "Challan & Worker",
      cell: (r) => (
        <div className="text-xs">
          <Link
            href={`/job-work/${r.jobWorkOrderId}`}
            className="font-mono font-semibold text-[#2787C9] hover:underline"
          >
            {r.challanNumber}
          </Link>
          <p className="text-[#718096]">{r.jobWorkerName}</p>
        </div>
      ),
    },
    {
      id: "output",
      header: "Good / Defective",
      cell: (r) => (
        <div className="text-xs">
          <span className="font-semibold text-[#229B70]">
            {r.totalAcceptedPieces} good
          </span>
          {r.totalRejectedPieces > 0 && (
            <span className="ml-1.5 font-medium text-[#D9534F]">
              • {r.totalRejectedPieces} def.
            </span>
          )}
          {r.unusedMaterialsReturned.length > 0 && (
            <p className="text-[11px] text-[#718096]">
              Returned:{" "}
              {r.unusedMaterialsReturned
                .map((u) => `${formatNumber(u.quantityReturned)} ${u.unit.toLowerCase()}`)
                .join(", ")}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "cost",
      header: "Mfg. Cost / Shirt",
      align: "right",
      cell: (r) => (
        <div className="text-xs tabular-nums">
          <p className="font-bold text-[#243447]">
            {r.totalAcceptedPieces > 0
              ? formatPaiseINR(r.allocatedCostPerGoodShirtPaise)
              : "—"}
          </p>
          <p className="text-[11px] text-[#718096]">
            Batch {formatPaiseINR(r.totalBatchCostPaise)}
          </p>
        </div>
      ),
    },
    {
      id: "payable",
      header: "Stitching Due",
      align: "right",
      cell: (r) => (
        <div className="flex flex-col items-end gap-1 text-xs">
          <span
            className={`font-semibold ${
              r.balancePayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
            }`}
          >
            {formatPaiseINR(r.balancePayablePaise)} /{" "}
            {formatPaiseINR(r.totalPayablePaise, false)}
          </span>
          <StatusBadge status={r.paymentStatus} />
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" asChild>
            <Link href={`/job-work/${r.jobWorkOrderId}`}>
              <Eye className="h-3.5 w-3.5" />
              Batch
            </Link>
          </Button>
          {canManageSuppliers && r.balancePayablePaise > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busyActionId === r.jobWorkerId}
              onClick={() => {
                const w = jobWorkers.find((x) => x._id === r.jobWorkerId);
                void openPaymentModal(
                  r.jobWorkerId,
                  r.jobWorkerName,
                  w?.outstandingPayablePaise ?? r.balancePayablePaise,
                  r._id
                );
              }}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay
            </Button>
          )}
        </div>
      ),
    },
  ];

  const workerColumns: DataColumn<JobWorkerSummaryDTO>[] = [
    {
      id: "name",
      header: "Garment Unit / Worker",
      cell: (w) => (
        <div>
          <Link
            href={`/suppliers/${w._id}`}
            className="font-semibold text-[#243447] hover:text-[#2787C9] hover:underline"
          >
            {w.name}
          </Link>
          <p className="mt-0.5 text-xs text-[#718096]">
            {w.contactPerson ? `${w.contactPerson} • ` : ""}
            {w.city || "Location N/A"}
            {w.phone ? ` • ${w.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "rate",
      header: "Stitch Rate",
      align: "right",
      cell: (w) => (
        <span className="text-xs font-semibold text-[#243447]">
          {formatPaiseINR(w.defaultStitchingRatePaise)}/pc
        </span>
      ),
    },
    {
      id: "batches",
      header: "Batches",
      align: "right",
      cell: (w) => (
        <div className="text-xs">
          <span className="font-semibold text-[#243447]">{w.totalOrders}</span>
          <span className="text-[#718096]">
            {" "}
            ({w.pendingOrders} open)
          </span>
        </div>
      ),
    },
    {
      id: "shirts",
      header: "Work Completed",
      align: "right",
      cell: (w) => (
        <div className="text-xs">
          <span className="font-semibold text-[#229B70]">
            {w.totalWorkCompletedPieces} good
          </span>
          {w.totalDefectivePieces > 0 && (
            <p className="text-[11px] text-[#D9534F]">
              {w.totalDefectivePieces} def.
            </p>
          )}
        </div>
      ),
    },
    {
      id: "charges",
      header: "Stitching Billed",
      align: "right",
      cell: (w) => formatPaiseINR(w.totalStitchingChargesPaise),
    },
    {
      id: "outstanding",
      header: "Payable Due",
      align: "right",
      cell: (w) => (
        <span
          className={`font-bold ${
            w.outstandingPayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
          }`}
        >
          {formatPaiseINR(w.outstandingPayablePaise)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (w) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" asChild>
            <Link href={`/suppliers/${w._id}`}>
              <BookOpen className="h-3.5 w-3.5" />
              Ledger
            </Link>
          </Button>
          {canManageSuppliers && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busyActionId === w._id}
                onClick={() =>
                  void openPaymentModal(
                    w._id,
                    w.name,
                    w.outstandingPayablePaise
                  )
                }
              >
                <CreditCard className="h-3.5 w-3.5" />
                Pay
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Edit ${w.name}`}
                onClick={() => {
                  setEditingWorker(toSupplierDTO(w));
                  setWorkerFormKey((k) => k + 1);
                  setWorkerFormOpen(true);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Job Work & Production Management"
        description="Issue raw fabric to external garment units, print challans, log partial shirt receipts, and track stitching costs."
        actions={
          <>
            {canManageSuppliers && (
              <Button
                variant="outline"
                onClick={() => {
                  setEditingWorker(null);
                  setWorkerFormKey((k) => k + 1);
                  setWorkerFormOpen(true);
                }}
              >
                <Users className="h-4 w-4" />
                Add Job Worker
              </Button>
            )}
            {canManage && (
              <Button onClick={openCreateOrder}>
                <Plus className="h-4 w-4" />
                New Job Work Order
              </Button>
            )}
          </>
        }
      />

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          title="Production Batches"
          value={report.totalOrders}
          subtitle={`${report.pendingOrders} pending • ${report.completedOrders} completed`}
          icon={Scissors}
          tone="sky"
        />
        <StatCard
          title="Net Fabric Issued"
          value={`${formatNumber(report.netFabricConsumedQty)} m`}
          subtitle={`Gross ${formatNumber(report.totalFabricIssuedQty)} m • Ret ${formatNumber(report.totalUnusedFabricReturnedQty)} m`}
          icon={ArrowRight}
          tone="neutral"
        />
        <StatCard
          title="Shirts Produced"
          value={`${report.totalShirtsProduced} pcs`}
          subtitle={
            report.defectiveQuantity > 0
              ? `${report.defectiveQuantity} defective (${report.defectRatePercent}%)`
              : `Of ${report.totalPlannedPieces} planned pcs`
          }
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title="Job Worker Payable"
          value={formatPaiseINR(report.jobWorkerPayablePaise)}
          subtitle={`Mfg Cost ${formatPaiseINR(report.productionCostPaise)}`}
          icon={Wallet}
          tone={report.jobWorkerPayablePaise > 0 ? "warning" : "success"}
        />
      </div>

      {/* Filters */}
      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search challan #, receipt #, garment unit, style, or colour..."
      >
        <NativeSelect
          className="sm:w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="ISSUED">Material Issued</option>
          <option value="IN_PROGRESS">In Production</option>
          <option value="PARTIAL_RECEIVED">Partially Received</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </NativeSelect>

        <NativeSelect
          className="sm:w-48"
          value={workerFilter}
          onChange={(e) => {
            const val = e.target.value;
            setWorkerFilter(val);
            void refreshDashboard(fromDate, toDate, val);
          }}
        >
          <option value="ALL">All Job Workers</option>
          {jobWorkers.map((w) => (
            <option key={w._id} value={w._id}>
              {w.name}
            </option>
          ))}
        </NativeSelect>

        <Input
          type="date"
          aria-label="Filter from date"
          className="sm:w-36"
          value={fromDate}
          onChange={(e) => {
            const val = e.target.value;
            setFromDate(val);
            void refreshDashboard(val, toDate, workerFilter);
          }}
        />
        <Input
          type="date"
          aria-label="Filter to date"
          className="sm:w-36"
          value={toDate}
          onChange={(e) => {
            const val = e.target.value;
            setToDate(val);
            void refreshDashboard(fromDate, val, workerFilter);
          }}
        />
      </FilterToolbar>

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">
            Orders & Dispatch ({filteredOrders.length})
          </TabsTrigger>
          <TabsTrigger value="receipts">
            Production Receipts ({filteredReceipts.length})
          </TabsTrigger>
          <TabsTrigger value="workers">
            Job Workers & Ledger ({filteredWorkers.length})
          </TabsTrigger>
          <TabsTrigger value="report">Job Work Report</TabsTrigger>
        </TabsList>

        {/* 1. ORDERS & DISPATCH */}
        <TabsContent value="orders" className="mt-4">
          <ResponsiveDataView
            data={filteredOrders}
            columns={orderColumns}
            keyExtractor={(o) => o._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<Scissors className="h-5 w-5" />}
                title="No job work orders found"
                description="Create a job work challan to issue raw fabric to a tailoring unit and track completed shirts."
                action={
                  canManage ? (
                    <Button size="sm" onClick={openCreateOrder}>
                      <Plus className="h-4 w-4" />
                      New Job Work Order
                    </Button>
                  ) : undefined
                }
              />
            }
            renderMobileCard={(o) => {
              const canReceive =
                canManage &&
                (o.status === "ISSUED" ||
                  o.status === "IN_PROGRESS" ||
                  o.status === "PARTIAL_RECEIVED");
              const pct =
                o.totalPlannedPieces > 0
                  ? Math.min(
                      100,
                      Math.round(
                        ((o.totalReceivedPieces + o.totalRejectedPieces) /
                          o.totalPlannedPieces) *
                          100
                      )
                    )
                  : 0;
              return (
                <Card>
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/job-work/${o._id}`}
                          className="font-mono text-sm font-bold text-[#2787C9] hover:underline"
                        >
                          {o.challanNumber}
                        </Link>
                        <p className="mt-0.5 truncate font-semibold text-[#243447]">
                          {o.styleCode} — {o.productName} ({o.primaryColor})
                        </p>
                        <p className="text-[#718096]">
                          {o.jobWorkerName} • {formatDate(o.orderDate)}
                        </p>
                      </div>
                      <StatusBadge status={o.status} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                      <div>
                        <p className="text-[#718096]">Fabric</p>
                        <p className="font-semibold tabular-nums text-[#243447]">
                          {formatNumber(o.netConsumedFabricQty)} m
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Good</p>
                        <p className="font-semibold tabular-nums text-[#229B70]">
                          {o.totalReceivedPieces}/{o.totalPlannedPieces}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[#718096]">Defective</p>
                        <p
                          className={`font-semibold tabular-nums ${
                            o.totalRejectedPieces > 0
                              ? "text-[#D9534F]"
                              : "text-[#718096]"
                          }`}
                        >
                          {o.totalRejectedPieces}
                        </p>
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4ECF2]">
                      <div
                        className="h-full rounded-full bg-[#2787C9]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canManage && o.status === "DRAFT" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-11 flex-1"
                            onClick={() => openEditDraft(o)}
                          >
                            <Edit3 className="h-4 w-4" />
                            Edit Draft
                          </Button>
                          <Button
                            size="sm"
                            className="min-h-11 flex-1"
                            disabled={busyActionId === o._id}
                            onClick={() => void quickDispatchDraft(o)}
                          >
                            <Send className="h-4 w-4" />
                            Dispatch
                          </Button>
                        </>
                      )}
                      {canManage && o.status === "ISSUED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 flex-1"
                          disabled={busyActionId === o._id}
                          onClick={() => void quickMarkInProduction(o)}
                        >
                          <Play className="h-4 w-4" />
                          In Production
                        </Button>
                      )}
                      {canReceive && (
                        <Button
                          size="sm"
                          className="min-h-11 flex-1"
                          onClick={() => openReceiveModal(o)}
                        >
                          <PackageCheck className="h-4 w-4" />
                          Receive
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        aria-label={`Print challan ${o.challanNumber}`}
                        onClick={() => setPrintOrder(o)}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        asChild
                      >
                        <Link href={`/job-work/${o._id}`}>Details</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            }}
          />
        </TabsContent>

        {/* 2. PRODUCTION RECEIPTS */}
        <TabsContent value="receipts" className="mt-4">
          <ResponsiveDataView
            data={filteredReceipts}
            columns={receiptColumns}
            keyExtractor={(r) => r._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<PackageCheck className="h-5 w-5" />}
                title="No production receipts recorded yet"
                description="Once shirts are received from a garment unit, partial and final receipts appear here with unit costs."
              />
            }
            renderMobileCard={(r) => (
              <Card>
                <CardContent className="space-y-3 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#2787C9]">
                        {r.receiptNumber}
                      </p>
                      <p className="text-[#718096]">
                        {formatDate(r.receiptDate)} • {r.challanNumber} •{" "}
                        {r.jobWorkerName}
                      </p>
                    </div>
                    <StatusBadge status={r.paymentStatus} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                    <div>
                      <p className="text-[#718096]">Output</p>
                      <p className="font-semibold text-[#229B70]">
                        {r.totalAcceptedPieces} good
                        {r.totalRejectedPieces > 0
                          ? ` / ${r.totalRejectedPieces} def`
                          : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Unit Cost</p>
                      <p className="font-semibold text-[#243447]">
                        {r.totalAcceptedPieces > 0
                          ? formatPaiseINR(
                              r.allocatedCostPerGoodShirtPaise,
                              false
                            )
                          : "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#718096]">Stitch Due</p>
                      <p className="font-bold text-[#D99B32]">
                        {formatPaiseINR(r.balancePayablePaise, false)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 flex-1"
                      asChild
                    >
                      <Link href={`/job-work/${r.jobWorkOrderId}`}>
                        <Eye className="h-4 w-4" />
                        View Batch
                      </Link>
                    </Button>
                    {canManageSuppliers && r.balancePayablePaise > 0 && (
                      <Button
                        size="sm"
                        className="min-h-11 flex-1"
                        onClick={() => {
                          const w = jobWorkers.find(
                            (x) => x._id === r.jobWorkerId
                          );
                          void openPaymentModal(
                            r.jobWorkerId,
                            r.jobWorkerName,
                            w?.outstandingPayablePaise ?? r.balancePayablePaise,
                            r._id
                          );
                        }}
                      >
                        <CreditCard className="h-4 w-4" />
                        Pay Stitching
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        {/* 3. JOB WORKERS & LEDGER */}
        <TabsContent value="workers" className="mt-4">
          <ResponsiveDataView
            data={filteredWorkers}
            columns={workerColumns}
            keyExtractor={(w) => w._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="No garment job workers registered"
                description="Add an external tailoring unit with default stitching rate per shirt."
                action={
                  canManageSuppliers ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingWorker(null);
                        setWorkerFormKey((k) => k + 1);
                        setWorkerFormOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Add Job Worker
                    </Button>
                  ) : undefined
                }
              />
            }
            renderMobileCard={(w) => (
              <Card>
                <CardContent className="space-y-3 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/suppliers/${w._id}`}
                        className="text-sm font-semibold text-[#243447] hover:text-[#2787C9]"
                      >
                        {w.name}
                      </Link>
                      <p className="text-[#718096]">
                        {w.contactPerson ? `${w.contactPerson} • ` : ""}
                        {w.city || "Location N/A"}
                        {w.phone ? ` • ${w.phone}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {formatPaiseINR(w.defaultStitchingRatePaise)}/pc
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                    <div>
                      <p className="text-[#718096]">Completed</p>
                      <p className="font-semibold text-[#229B70]">
                        {w.totalWorkCompletedPieces} pcs
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Stitching</p>
                      <p className="font-semibold text-[#243447]">
                        {formatPaiseINR(w.totalStitchingChargesPaise, false)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#718096]">Due</p>
                      <p className="font-bold text-[#D99B32]">
                        {formatPaiseINR(w.outstandingPayablePaise, false)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 flex-1"
                      asChild
                    >
                      <Link href={`/suppliers/${w._id}`}>
                        <BookOpen className="h-4 w-4" />
                        Ledger
                      </Link>
                    </Button>
                    {canManageSuppliers && (
                      <Button
                        size="sm"
                        className="min-h-11 flex-1"
                        onClick={() =>
                          void openPaymentModal(
                            w._id,
                            w.name,
                            w.outstandingPayablePaise
                          )
                        }
                      >
                        <CreditCard className="h-4 w-4" />
                        Pay
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        {/* 4. JOB WORK REPORT */}
        <TabsContent value="report" className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <StatCard
              title="Total Orders"
              value={report.totalOrders}
              subtitle={`Draft ${report.draftOrders} • Cancelled ${report.cancelledOrders}`}
              icon={BarChart3}
              tone="sky"
            />
            <StatCard
              title="Pending vs Completed"
              value={`${report.pendingOrders} / ${report.completedOrders}`}
              subtitle="Pending active vs closed batches"
              icon={Scissors}
              tone="warning"
            />
            <StatCard
              title="Fabric Issued (Net)"
              value={`${formatNumber(report.netFabricConsumedQty)} m`}
              subtitle={`Issued ${formatNumber(report.totalFabricIssuedQty)} m • Wastage ${formatNumber(report.totalWastageQty)} m`}
              icon={ArrowRight}
              tone="neutral"
            />
            <StatCard
              title="Avg Cost / Good Shirt"
              value={formatPaiseINR(report.avgCostPerGoodShirtPaise)}
              subtitle={`${report.totalShirtsProduced} good • ${report.defectiveQuantity} defective`}
              icon={CheckCircle2}
              tone="success"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Production Cost & Payables Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                <p className="text-[#718096]">Fabric Consumed</p>
                <p className="mt-1 text-sm font-bold text-[#243447]">
                  {formatPaiseINR(report.totalFabricConsumedCostPaise)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                <p className="text-[#718096]">Accessories</p>
                <p className="mt-1 text-sm font-bold text-[#243447]">
                  {formatPaiseINR(report.totalAccessoriesCostPaise)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                <p className="text-[#718096]">Stitching Charges</p>
                <p className="mt-1 text-sm font-bold text-[#243447]">
                  {formatPaiseINR(report.totalStitchingCostPaise)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                <p className="text-[#718096]">Pack / Trans / Fin.</p>
                <p className="mt-1 text-sm font-bold text-[#243447]">
                  {formatPaiseINR(report.totalOverheadsCostPaise)}
                </p>
              </div>
              <div className="rounded-lg border border-[#69B6E6]/45 bg-[#EAF5FC]/70 p-3">
                <p className="text-[#1B679D]">Total Prod. Cost</p>
                <p className="mt-1 text-sm font-bold text-[#1B679D]">
                  {formatPaiseINR(report.productionCostPaise)}
                </p>
              </div>
              <div className="rounded-lg border border-[#D99B32]/35 bg-[#FDF6E8] p-3">
                <p className="text-[#9A6B16]">Worker Payable</p>
                <p className="mt-1 text-sm font-bold text-[#9A6B16]">
                  {formatPaiseINR(report.jobWorkerPayablePaise)}
                </p>
              </div>
            </CardContent>
          </Card>

          <ResponsiveDataView
            data={report.byWorker}
            keyExtractor={(r) => r.workerId}
            columns={[
              {
                id: "worker",
                header: "Job Worker",
                cell: (r) => (
                  <Link
                    href={`/suppliers/${r.workerId}`}
                    className="font-semibold text-[#243447] hover:text-[#2787C9] hover:underline"
                  >
                    {r.workerName}
                  </Link>
                ),
              },
              {
                id: "orders",
                header: "Orders (Done)",
                align: "right",
                cell: (r) => `${r.ordersCount} (${r.completedOrders})`,
              },
              {
                id: "fabric",
                header: "Fabric Issued",
                align: "right",
                cell: (r) => `${formatNumber(r.fabricIssuedQty)} m`,
              },
              {
                id: "good",
                header: "Good Shirts",
                align: "right",
                cellClassName: "font-semibold text-[#229B70]",
                cell: (r) => r.goodShirts,
              },
              {
                id: "def",
                header: "Defective",
                align: "right",
                cellClassName: "text-[#D9534F]",
                cell: (r) => r.defectiveShirts,
              },
              {
                id: "cost",
                header: "Prod. Cost",
                align: "right",
                cell: (r) => formatPaiseINR(r.productionCostPaise),
              },
              {
                id: "due",
                header: "Payable Due",
                align: "right",
                cellClassName: "font-bold text-[#D99B32]",
                cell: (r) => formatPaiseINR(r.outstandingPayablePaise),
              },
            ]}
            renderMobileCard={(r) => (
              <Card>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/suppliers/${r.workerId}`}
                      className="text-sm font-semibold text-[#243447]"
                    >
                      {r.workerName}
                    </Link>
                    <Badge variant="outline">
                      {r.ordersCount} batches ({r.completedOrders} done)
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                    <div>
                      <p className="text-[#718096]">Output</p>
                      <p className="font-semibold text-[#229B70]">
                        {r.goodShirts} / {r.defectiveShirts} def
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Cost</p>
                      <p className="font-semibold text-[#243447]">
                        {formatPaiseINR(r.productionCostPaise, false)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#718096]">Payable</p>
                      <p className="font-bold text-[#D99B32]">
                        {formatPaiseINR(r.outstandingPayablePaise, false)}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <JobWorkFormDialog
        key={`${editingOrder?._id ?? "new"}-${formKey}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        editingOrder={editingOrder}
        jobWorkers={activeWorkersForForm}
        products={products}
        rawMaterials={rawMaterials}
        preferredSizes={preferredSizes}
        defaultJobWorkerId={defaultJobWorkerId}
        onSaved={() => refreshDashboard()}
      />

      <ProductionReceiptDialog
        key={`${receiptOrder?._id ?? "rec"}-${receiptKey}`}
        open={Boolean(receiptOrder)}
        onOpenChange={(open) => {
          if (!open) setReceiptOrder(null);
        }}
        order={receiptOrder}
        onRecorded={() => refreshDashboard()}
      />

      <ChallanPrintDialog
        open={Boolean(printOrder)}
        onOpenChange={(open) => {
          if (!open) setPrintOrder(null);
        }}
        order={printOrder}
        jobWorker={
          printOrder
            ? jobWorkers.find((w) => w._id === printOrder.jobWorkerId) ?? null
            : null
        }
        company={company}
      />

      {statusDialogState && (
        <JobWorkStatusDialog
          key={`${statusDialogState.order._id}-${statusDialogState.key}`}
          open={Boolean(statusDialogState)}
          onOpenChange={(open) => {
            if (!open) setStatusDialogState(null);
          }}
          order={statusDialogState.order}
          targetStatus={statusDialogState.targetStatus}
          onUpdated={() => refreshDashboard()}
        />
      )}

      <SupplierFormDialog
        key={`${editingWorker?._id ?? "worker-new"}-${workerFormKey}`}
        open={workerFormOpen}
        onOpenChange={setWorkerFormOpen}
        editingSupplier={editingWorker}
        defaultPartyType="JOB_WORKER"
        onSaved={() => refreshDashboard()}
      />

      <RecordSupplierPaymentDialog
        key={`${payState?.supplier._id ?? "pay"}-${payState?.key ?? 0}`}
        open={Boolean(payState)}
        onOpenChange={(open) => {
          if (!open) setPayState(null);
        }}
        supplier={payState?.supplier ?? null}
        openPurchases={payState?.openPurchases ?? []}
        openReceipts={payState?.openReceipts ?? []}
        preselectedReceiptId={payState?.preselectedReceiptId}
        onRecorded={() => refreshDashboard()}
      />
    </div>
  );
}
