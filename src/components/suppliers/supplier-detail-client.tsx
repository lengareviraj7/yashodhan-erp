"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  FileText,
  Scissors,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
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
import { SupplierFormDialog } from "@/components/suppliers/supplier-form-dialog";
import { RecordSupplierPaymentDialog } from "@/components/suppliers/record-supplier-payment-dialog";
import { PurchaseDetailDialog } from "@/components/purchases/purchase-detail-dialog";
import { formatDate, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import type {
  SupplierDTO,
  SupplierLedgerEntryDTO,
  SupplierPaymentDTO,
} from "@/services/supplier.service";
import type { FabricPurchaseDTO } from "@/services/purchase.service";
import type { ProductionReceiptDTO } from "@/services/job-work.service";

interface JobWorkWorkerSummary {
  totalOrders: number;
  completedOrders: number;
  totalWorkCompletedPieces: number;
  totalDefectivePieces: number;
  totalStitchingChargesPaise: number;
}

interface SupplierDetailClientProps {
  userRole: UserRole;
  initialSupplier: SupplierDTO;
  initialOpenPurchases: FabricPurchaseDTO[];
  initialOpenReceipts: ProductionReceiptDTO[];
  initialPurchases: FabricPurchaseDTO[];
  initialProductionReceipts: ProductionReceiptDTO[];
  initialJobWorkSummary: JobWorkWorkerSummary;
  initialPayments: SupplierPaymentDTO[];
  initialLedgerEntries: SupplierLedgerEntryDTO[];
}

function entryTypeBadge(entryType: string) {
  switch (entryType) {
    case "FABRIC_PURCHASE":
    case "JOB_WORK_CHARGE":
      return "default" as const;
    case "SUPPLIER_PAYMENT":
      return "success" as const;
    case "OPENING_BALANCE":
      return "secondary" as const;
    default:
      return "warning" as const;
  }
}

export function SupplierDetailClient({
  userRole,
  initialSupplier,
  initialOpenPurchases,
  initialOpenReceipts,
  initialPurchases,
  initialProductionReceipts,
  initialJobWorkSummary,
  initialPayments,
  initialLedgerEntries,
}: SupplierDetailClientProps) {
  const { toast } = useToast();
  const canEdit = hasPermission(userRole, "suppliers:manage");
  const canCreatePurchase = hasPermission(userRole, "purchases:create");
  const canManageJobWork = hasPermission(userRole, "jobWork:manage");

  const [supplier, setSupplier] = useState<SupplierDTO>(initialSupplier);
  const [openPurchases, setOpenPurchases] =
    useState<FabricPurchaseDTO[]>(initialOpenPurchases);
  const [openReceipts, setOpenReceipts] =
    useState<ProductionReceiptDTO[]>(initialOpenReceipts);
  const [purchases, setPurchases] =
    useState<FabricPurchaseDTO[]>(initialPurchases);
  const [productionReceipts, setProductionReceipts] = useState<
    ProductionReceiptDTO[]
  >(initialProductionReceipts);
  const [jobWorkSummary, setJobWorkSummary] = useState<JobWorkWorkerSummary>(
    initialJobWorkSummary
  );
  const [payments, setPayments] =
    useState<SupplierPaymentDTO[]>(initialPayments);
  const [ledgerEntries, setLedgerEntries] =
    useState<SupplierLedgerEntryDTO[]>(initialLedgerEntries);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [entryTypeFilter, setEntryTypeFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);

  // Dialogs
  const [editOpen, setEditOpen] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const [payOpen, setPayOpen] = useState(false);
  const [payKey, setPayKey] = useState(0);
  const [preselectPurchaseId, setPreselectPurchaseId] = useState<
    string | undefined
  >(undefined);
  const [preselectReceiptId, setPreselectReceiptId] = useState<
    string | undefined
  >(undefined);
  const [detailPurchase, setDetailPurchase] =
    useState<FabricPurchaseDTO | null>(null);

  async function reloadDetail(
    nextFrom = fromDate,
    nextTo = toDate,
    nextEntryType = entryTypeFilter
  ) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextFrom) qs.set("from", nextFrom);
      if (nextTo) qs.set("to", nextTo);
      if (nextEntryType && nextEntryType !== "ALL") {
        qs.set("entryType", nextEntryType);
      }

      const res = await fetch(`/api/suppliers/${supplier._id}?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Refresh failed",
          description: data.error || "Unable to load supplier ledger.",
          variant: "error",
        });
        return;
      }

      setSupplier(data.supplier);
      setOpenPurchases(data.openPurchases || []);
      setOpenReceipts(data.openReceipts || []);
      setPurchases(data.purchases || []);
      setProductionReceipts(data.productionReceipts || []);
      if (data.jobWorkSummary) {
        setJobWorkSummary(data.jobWorkSummary);
      }
      setPayments(data.payments || []);
      setLedgerEntries(data.ledgerEntries || []);
    } finally {
      setLoading(false);
    }
  }

  function openPaymentDialog(purchaseId?: string, receiptId?: string) {
    setPreselectPurchaseId(purchaseId);
    setPreselectReceiptId(receiptId);
    setPayKey((k) => k + 1);
    setPayOpen(true);
  }

  const ledgerColumns: DataColumn<SupplierLedgerEntryDTO>[] = [
    {
      id: "date",
      header: "Date",
      cell: (entry) => (
        <span className="text-xs text-[#718096]">
          {formatDate(entry.entryDate)}
        </span>
      ),
    },
    {
      id: "ref",
      header: "Voucher / Ref",
      cell: (entry) => (
        <span className="font-mono text-xs font-semibold text-[#2787C9]">
          {entry.referenceNumber}
        </span>
      ),
    },
    {
      id: "type",
      header: "Type",
      cell: (entry) => (
        <Badge variant={entryTypeBadge(entry.entryType)}>
          {entry.entryType.replaceAll("_", " ")}
        </Badge>
      ),
    },
    {
      id: "desc",
      header: "Description",
      cell: (entry) => (
        <span className="text-xs text-[#243447]">{entry.description}</span>
      ),
    },
    {
      id: "credit",
      header: "Purchase / Credit (+)",
      align: "right",
      cell: (entry) =>
        entry.creditPaise > 0 ? (
          <span className="font-medium text-[#243447]">
            {formatPaiseINR(entry.creditPaise)}
          </span>
        ) : (
          <span className="text-xs text-[#718096]">—</span>
        ),
    },
    {
      id: "debit",
      header: "Paid / Debit (-)",
      align: "right",
      cell: (entry) =>
        entry.debitPaise > 0 ? (
          <span className="font-medium text-[#229B70]">
            -{formatPaiseINR(entry.debitPaise)}
          </span>
        ) : (
          <span className="text-xs text-[#718096]">—</span>
        ),
    },
    {
      id: "balance",
      header: "Balance Due",
      align: "right",
      cellClassName: "font-bold text-[#243447]",
      cell: (entry) => formatPaiseINR(entry.runningBalancePaise),
    },
  ];

  const purchaseColumns: DataColumn<FabricPurchaseDTO>[] = [
    {
      id: "purNo",
      header: "Purchase #",
      cell: (p) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#2787C9]">
            {p.purchaseNumber}
          </p>
          {p.supplierInvoiceNo && (
            <p className="text-[11px] text-[#718096]">
              Bill #{p.supplierInvoiceNo}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "date",
      header: "Date",
      cell: (p) => (
        <span className="text-xs text-[#718096]">
          {formatDate(p.purchaseDate)}
        </span>
      ),
    },
    {
      id: "items",
      header: "Fabrics",
      cell: (p) => (
        <span className="text-xs text-[#243447]">
          {p.items
            .map((it) => `${it.materialName} (${it.quantity} ${it.unit.toLowerCase()})`)
            .join(", ")}
        </span>
      ),
    },
    {
      id: "total",
      header: "Total Amount",
      align: "right",
      cellClassName: "font-semibold text-[#243447]",
      cell: (p) => formatPaiseINR(p.grandTotalPaise),
    },
    {
      id: "paid",
      header: "Paid",
      align: "right",
      cellClassName: "text-[#229B70]",
      cell: (p) => formatPaiseINR(p.paidAmountPaise),
    },
    {
      id: "due",
      header: "Outstanding",
      align: "right",
      cell: (p) => (
        <div className="flex flex-col items-end gap-1">
          <span
            className={`font-semibold ${
              p.balancePayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
            }`}
          >
            {formatPaiseINR(p.balancePayablePaise)}
          </span>
          <StatusBadge status={p.paymentStatus} />
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (p) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDetailPurchase(p)}
          >
            <Eye className="h-3.5 w-3.5" />
            Bill
          </Button>
          {canEdit && p.balancePayablePaise > 0 && p.status === "POSTED" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openPaymentDialog(p._id)}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay
            </Button>
          )}
        </div>
      ),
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
          <Link
            href={`/job-work/${r.jobWorkOrderId}`}
            className="text-[11px] text-[#718096] hover:text-[#2787C9] hover:underline"
          >
            Challan {r.challanNumber}
          </Link>
        </div>
      ),
    },
    {
      id: "date",
      header: "Date",
      cell: (r) => (
        <span className="text-xs text-[#718096]">
          {formatDate(r.receiptDate)}
        </span>
      ),
    },
    {
      id: "output",
      header: "Shirts Output",
      cell: (r) => (
        <div className="text-xs">
          <span className="font-semibold text-[#229B70]">
            {r.totalAcceptedPieces} good
          </span>
          {r.totalRejectedPieces > 0 && (
            <span className="ml-1.5 text-[#D9534F]">
              • {r.totalRejectedPieces} defective
            </span>
          )}
        </div>
      ),
    },
    {
      id: "charge",
      header: "Stitching Payable",
      align: "right",
      cellClassName: "font-semibold text-[#243447]",
      cell: (r) => formatPaiseINR(r.totalPayablePaise),
    },
    {
      id: "paid",
      header: "Paid",
      align: "right",
      cellClassName: "text-[#229B70]",
      cell: (r) => formatPaiseINR(r.paidAmountPaise),
    },
    {
      id: "due",
      header: "Outstanding",
      align: "right",
      cell: (r) => (
        <div className="flex flex-col items-end gap-1">
          <span
            className={`font-semibold ${
              r.balancePayablePaise > 0 ? "text-[#D99B32]" : "text-[#229B70]"
            }`}
          >
            {formatPaiseINR(r.balancePayablePaise)}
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
          {canEdit && r.balancePayablePaise > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openPaymentDialog(undefined, r._id)}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay
            </Button>
          )}
        </div>
      ),
    },
  ];

  const paymentColumns: DataColumn<SupplierPaymentDTO>[] = [
    {
      id: "payNo",
      header: "Payment #",
      cell: (pay) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs font-semibold text-[#2787C9]">
            {pay.paymentNumber}
          </span>
          <Badge variant={pay.isAtPurchase ? "secondary" : "default"}>
            {pay.isAtPurchase ? "At Purchase" : "Separate"}
          </Badge>
        </div>
      ),
    },
    {
      id: "date",
      header: "Date",
      cell: (pay) => (
        <span className="text-xs text-[#718096]">
          {formatDate(pay.paymentDate)}
        </span>
      ),
    },
    {
      id: "mode",
      header: "Mode & Ref",
      cell: (pay) => (
        <div className="text-xs">
          <p className="font-medium text-[#243447]">
            {pay.paymentMode.replaceAll("_", " ")}
          </p>
          {pay.referenceNo && (
            <p className="font-mono text-[11px] text-[#718096]">
              Ref: {pay.referenceNo}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "allocations",
      header: "Applied Invoices",
      cell: (pay) => (
        <div className="flex flex-wrap gap-1">
          {pay.allocations.map((a) => (
            <Badge key={a.fabricPurchaseId} variant="outline">
              {a.purchaseNumber}: {formatPaiseINR(a.allocatedPaise, false)}
            </Badge>
          ))}
          {(pay.productionAllocations ?? []).map((a) => (
            <Badge key={a.productionReceiptId} variant="outline">
              {a.receiptNumber}: {formatPaiseINR(a.allocatedPaise, false)}
            </Badge>
          ))}
          {pay.unallocatedPaise > 0 && (
            <Badge variant="secondary">
              On-Account: {formatPaiseINR(pay.unallocatedPaise, false)}
            </Badge>
          )}
        </div>
      ),
    },
    {
      id: "notes",
      header: "Remarks",
      cell: (pay) => (
        <span className="text-xs text-[#718096]">{pay.notes || "—"}</span>
      ),
    },
    {
      id: "amount",
      header: "Amount Paid",
      align: "right",
      cellClassName: "font-bold text-[#229B70]",
      cell: (pay) => formatPaiseINR(pay.amountPaise),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/suppliers">
            <ArrowLeft className="h-4 w-4" />
            Back to Suppliers
          </Link>
        </Button>
      </div>

      <PageHeader
        title={supplier.name}
        description={`${
          supplier.partyType === "FABRIC_SUPPLIER"
            ? "Fabric Supplier"
            : supplier.partyType === "JOB_WORKER"
              ? "Garment Job-Worker"
              : "Fabric Supplier & Job-Worker"
        }${supplier.city ? ` • ${supplier.city}` : ""}${
          supplier.phone ? ` • ${supplier.phone}` : ""
        }`}
        badge={<StatusBadge status={supplier.isActive ? "ACTIVE" : "INACTIVE"} />}
        actions={
          <>
            {canCreatePurchase && supplier.partyType !== "JOB_WORKER" && (
              <Button variant="outline" asChild>
                <Link href={`/purchases?new=1&supplierId=${supplier._id}`}>
                  <ShoppingCart className="h-4 w-4" />
                  Record Purchase
                </Link>
              </Button>
            )}
            {canManageJobWork && supplier.partyType !== "FABRIC_SUPPLIER" && (
              <Button variant="outline" asChild>
                <Link href={`/job-work?new=1&jobWorkerId=${supplier._id}`}>
                  <Scissors className="h-4 w-4" />
                  Assign Job Work
                </Link>
              </Button>
            )}
            {canEdit && (
              <>
                <Button variant="outline" onClick={() => {
                  setEditKey((k) => k + 1);
                  setEditOpen(true);
                }}>
                  <Edit3 className="h-4 w-4" />
                  Edit Party
                </Button>
                <Button onClick={() => openPaymentDialog()}>
                  <CreditCard className="h-4 w-4" />
                  Record Payment
                </Button>
              </>
            )}
          </>
        }
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <p className="text-[#718096]">Contact Person</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {supplier.contactPerson || "—"}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">Mobile Number</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {supplier.phone || "—"}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">City / Village</p>
            <p className="mt-0.5 font-medium text-[#243447]">
              {supplier.city || "—"}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">GSTIN & State</p>
            <p className="mt-0.5 font-mono font-medium text-[#243447]">
              {supplier.gstin ? `${supplier.gstin} (${supplier.stateCode})` : `Unregistered (State ${supplier.stateCode || "27"})`}
            </p>
          </div>
          <div>
            <p className="text-[#718096]">Address</p>
            <p className="mt-0.5 truncate font-medium text-[#243447]">
              {supplier.address || "—"}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          title="Opening Balance"
          value={formatPaiseINR(supplier.openingBalancePaise)}
          subtitle="Initial payable carry-forward"
          icon={BookOpen}
          tone="neutral"
        />
        <StatCard
          title={
            supplier.partyType === "JOB_WORKER"
              ? "Total Stitching Billed"
              : "Total Billed"
          }
          value={formatPaiseINR(supplier.totalBilledPaise)}
          subtitle={
            supplier.partyType === "JOB_WORKER"
              ? `${productionReceipts.length} stitching receipts`
              : `${purchases.length} bills${
                  productionReceipts.length > 0
                    ? ` • ${productionReceipts.length} stitching receipts`
                    : ""
                }`
          }
          icon={supplier.partyType === "JOB_WORKER" ? Scissors : ShoppingCart}
          tone="sky"
        />
        <StatCard
          title="Total Payments"
          value={formatPaiseINR(supplier.totalPaidPaise)}
          subtitle={`${payments.length} posted payouts`}
          icon={CreditCard}
          tone="success"
        />
        <StatCard
          title="Current Outstanding"
          value={formatPaiseINR(supplier.outstandingPayablePaise)}
          subtitle="Opening + Billed - Payments"
          icon={Wallet}
          tone={supplier.outstandingPayablePaise > 0 ? "warning" : "success"}
        />
      </div>

      {(supplier.partyType !== "FABRIC_SUPPLIER" ||
        jobWorkSummary.totalOrders > 0) && (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <StatCard
            title="Job Work Batches"
            value={`${jobWorkSummary.totalOrders}`}
            subtitle={`${jobWorkSummary.completedOrders} completed`}
            icon={Scissors}
            tone="sky"
          />
          <StatCard
            title="Good Shirts Stitched"
            value={`${jobWorkSummary.totalWorkCompletedPieces} pcs`}
            subtitle={
              jobWorkSummary.totalDefectivePieces > 0
                ? `${jobWorkSummary.totalDefectivePieces} defective pieces`
                : "Zero defects logged"
            }
            icon={CheckCircle2}
            tone="success"
          />
          <StatCard
            title="Total Stitching Charges"
            value={formatPaiseINR(jobWorkSummary.totalStitchingChargesPaise)}
            subtitle="Earned across production receipts"
            icon={CreditCard}
            tone="neutral"
          />
          <StatCard
            title="Default Rate / Shirt"
            value={formatPaiseINR(supplier.defaultStitchingRatePaise)}
            subtitle="Pre-filled on new challans"
            icon={BookOpen}
            tone="neutral"
          />
        </div>
      )}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
            Statement Filter
          </div>
          <NativeSelect
            className="sm:w-44"
            value={entryTypeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setEntryTypeFilter(val);
              void reloadDetail(fromDate, toDate, val);
            }}
          >
            <option value="ALL">All Entries</option>
            <option value="FABRIC_PURCHASE">Purchases Only</option>
            <option value="JOB_WORK_CHARGE">Stitching Charges</option>
            <option value="SUPPLIER_PAYMENT">Payments Only</option>
            <option value="OPENING_BALANCE">Opening Balance</option>
          </NativeSelect>
          <Input
            type="date"
            aria-label="Statement from date"
            className="sm:w-36"
            value={fromDate}
            onChange={(e) => {
              const val = e.target.value;
              setFromDate(val);
              void reloadDetail(val, toDate, entryTypeFilter);
            }}
          />
          <Input
            type="date"
            aria-label="Statement to date"
            className="sm:w-36"
            value={toDate}
            onChange={(e) => {
              const val = e.target.value;
              setToDate(val);
              void reloadDetail(fromDate, val, entryTypeFilter);
            }}
          />
          {(fromDate || toDate || entryTypeFilter !== "ALL") && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFromDate("");
                setToDate("");
                setEntryTypeFilter("ALL");
                void reloadDetail("", "", "ALL");
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue="ledger">
        <TabsList>
          <TabsTrigger value="ledger">
            Ledger Statement ({ledgerEntries.length})
          </TabsTrigger>
          <TabsTrigger value="receipts">
            Stitching Receipts ({productionReceipts.length})
          </TabsTrigger>
          <TabsTrigger value="purchases">
            Purchase Invoices ({purchases.length})
          </TabsTrigger>
          <TabsTrigger value="payments">
            Payment History ({payments.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="mt-4">
          <ResponsiveDataView
            data={ledgerEntries}
            columns={ledgerColumns}
            keyExtractor={(e) => e._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="No ledger transactions yet"
                description="Purchases and supplier payments appear here chronologically with live running payable balance."
              />
            }
            renderMobileCard={(entry) => (
              <Card>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant={entryTypeBadge(entry.entryType)}>
                        {entry.entryType.replaceAll("_", " ")}
                      </Badge>
                      <p className="mt-1 font-mono font-semibold text-[#2787C9]">
                        {entry.referenceNumber}
                      </p>
                    </div>
                    <div className="text-right">
                      {entry.creditPaise > 0 ? (
                        <p className="text-sm font-bold text-[#243447]">
                          +{formatPaiseINR(entry.creditPaise)}
                        </p>
                      ) : (
                        <p className="text-sm font-bold text-[#229B70]">
                          -{formatPaiseINR(entry.debitPaise)}
                        </p>
                      )}
                      <p className="text-[#718096]">
                        Bal: {formatPaiseINR(entry.runningBalancePaise)}
                      </p>
                    </div>
                  </div>
                  <p className="text-[#243447]">{entry.description}</p>
                  <p className="text-[11px] text-[#718096]">
                    {formatDate(entry.entryDate)}
                  </p>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        <TabsContent value="receipts" className="mt-4">
          <ResponsiveDataView
            data={productionReceipts}
            columns={receiptColumns}
            keyExtractor={(r) => r._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<Scissors className="h-5 w-5" />}
                title="No stitching receipts yet"
                description="Completed or partial production receipts from this garment unit appear here."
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
                        {formatDate(r.receiptDate)} • Challan {r.challanNumber}
                      </p>
                    </div>
                    <StatusBadge status={r.paymentStatus} />
                  </div>
                  <p className="font-medium text-[#243447]">
                    {r.totalAcceptedPieces} good pcs
                    {r.totalRejectedPieces > 0
                      ? ` • ${r.totalRejectedPieces} defective`
                      : ""}
                  </p>
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                    <div>
                      <p className="text-[#718096]">Stitching</p>
                      <p className="font-semibold text-[#243447]">
                        {formatPaiseINR(r.totalPayablePaise, false)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Paid</p>
                      <p className="font-semibold text-[#229B70]">
                        {formatPaiseINR(r.paidAmountPaise, false)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#718096]">Due</p>
                      <p className="font-bold text-[#D99B32]">
                        {formatPaiseINR(r.balancePayablePaise, false)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      asChild
                    >
                      <Link href={`/job-work/${r.jobWorkOrderId}`}>
                        <Eye className="h-4 w-4" />
                        Batch
                      </Link>
                    </Button>
                    {canEdit && r.balancePayablePaise > 0 && (
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => openPaymentDialog(undefined, r._id)}
                      >
                        <CreditCard className="h-4 w-4" />
                        Pay Due
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        <TabsContent value="purchases" className="mt-4">
          <ResponsiveDataView
            data={purchases}
            columns={purchaseColumns}
            keyExtractor={(p) => p._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title="No purchase invoices found"
                description="Record a raw fabric purchase bill from this supplier to view itemized invoices here."
              />
            }
            renderMobileCard={(p) => (
              <Card>
                <CardContent className="space-y-3 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#2787C9]">
                        {p.purchaseNumber}
                      </p>
                      <p className="text-[#718096]">
                        {formatDate(p.purchaseDate)}
                        {p.supplierInvoiceNo
                          ? ` • Bill #${p.supplierInvoiceNo}`
                          : ""}
                      </p>
                    </div>
                    <StatusBadge status={p.paymentStatus} />
                  </div>
                  <p className="text-[#243447]">
                    {p.items
                      .map((it) => `${it.materialName} (${it.quantity} ${it.unit.toLowerCase()})`)
                      .join(", ")}
                  </p>
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2.5">
                    <div>
                      <p className="text-[#718096]">Total</p>
                      <p className="font-semibold text-[#243447]">
                        {formatPaiseINR(p.grandTotalPaise, false)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#718096]">Paid</p>
                      <p className="font-semibold text-[#229B70]">
                        {formatPaiseINR(p.paidAmountPaise, false)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#718096]">Due</p>
                      <p className="font-bold text-[#D99B32]">
                        {formatPaiseINR(p.balancePayablePaise, false)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => setDetailPurchase(p)}
                    >
                      <Eye className="h-4 w-4" />
                      View Bill
                    </Button>
                    {canEdit &&
                      p.balancePayablePaise > 0 &&
                      p.status === "POSTED" && (
                        <Button
                          size="sm"
                          className="flex-1"
                          onClick={() => openPaymentDialog(p._id)}
                        >
                          <CreditCard className="h-4 w-4" />
                          Pay Due
                        </Button>
                      )}
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <ResponsiveDataView
            data={payments}
            columns={paymentColumns}
            keyExtractor={(pay) => pay._id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={<CreditCard className="h-5 w-5" />}
                title="No payments recorded yet"
                description="Use Record Payment to pay against pending bills or settle the supplier's account."
              />
            }
            renderMobileCard={(pay) => (
              <Card>
                <CardContent className="space-y-2.5 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#2787C9]">
                        {pay.paymentNumber}
                      </p>
                      <p className="text-[#718096]">
                        {formatDate(pay.paymentDate)} •{" "}
                        {pay.paymentMode.replaceAll("_", " ")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#229B70]">
                        {formatPaiseINR(pay.amountPaise)}
                      </p>
                      <Badge variant={pay.isAtPurchase ? "secondary" : "default"}>
                        {pay.isAtPurchase ? "At Purchase" : "Separate"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {pay.allocations.map((a) => (
                      <Badge key={a.fabricPurchaseId} variant="outline">
                        {a.purchaseNumber}: {formatPaiseINR(a.allocatedPaise, false)}
                      </Badge>
                    ))}
                    {(pay.productionAllocations ?? []).map((a) => (
                      <Badge key={a.productionReceiptId} variant="outline">
                        {a.receiptNumber}: {formatPaiseINR(a.allocatedPaise, false)}
                      </Badge>
                    ))}
                    {pay.unallocatedPaise > 0 && (
                      <Badge variant="secondary">
                        On-Account: {formatPaiseINR(pay.unallocatedPaise, false)}
                      </Badge>
                    )}
                  </div>
                  {(pay.referenceNo || pay.notes) && (
                    <p className="text-[#718096]">
                      {pay.referenceNo ? `Ref: ${pay.referenceNo} • ` : ""}
                      {pay.notes}
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>
      </Tabs>

      <SupplierFormDialog
        key={`${supplier._id}-edit-${editKey}`}
        open={editOpen}
        onOpenChange={setEditOpen}
        editingSupplier={supplier}
        onSaved={(updated) => setSupplier(updated)}
      />

      <RecordSupplierPaymentDialog
        key={`${supplier._id}-pay-${payKey}`}
        open={payOpen}
        onOpenChange={setPayOpen}
        supplier={supplier}
        openPurchases={openPurchases}
        openReceipts={openReceipts}
        preselectedPurchaseId={preselectPurchaseId}
        preselectedReceiptId={preselectReceiptId}
        onRecorded={() => reloadDetail()}
      />

      <PurchaseDetailDialog
        open={Boolean(detailPurchase)}
        onOpenChange={(open) => {
          if (!open) setDetailPurchase(null);
        }}
        purchase={detailPurchase}
      />
    </div>
  );
}
