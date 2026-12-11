"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Minus, PackageCheck, Plus, RotateCcw } from "lucide-react";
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
import { formatDate, formatPaiseINR, paiseToRupees, toISODateInput } from "@/lib/format";
import type { BillingProductCatalogDTO } from "@/services/billing.service";
import type { CustomerDTO } from "@/services/customer.service";
import type {
  ReturnableInvoiceVariantDTO,
  SalesReturnDTO,
} from "@/services/sales-return.service";

export type ReturnRefundModeInput =
  | "ADJUST_BALANCE"
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER";

export interface ReturnInvoiceOption {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: string;
  grandTotalPaise: number;
}

export interface ReturnCustomerOption {
  _id: string;
  shopName: string;
  phone?: string;
}

interface ReturnProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialCustomerId?: string;
  initialCustomerName?: string;
  initialSalesInvoiceId?: string;
  initialInvoiceNumber?: string;
  lockCustomer?: boolean;
  customers?: ReturnCustomerOption[];
  catalogProducts?: BillingProductCatalogDTO[];
  customerInvoices?: ReturnInvoiceOption[];
  onRecorded?: (result: {
    salesReturn: SalesReturnDTO;
    customer: CustomerDTO;
  }) => void;
}

interface ReturnRowDraft {
  qty: number;
  restockable: boolean;
  rateOverride?: string;
}

const REASON_PRESETS = [
  "Size exchange / fit issue",
  "Colour mismatch",
  "Damaged stitching / defect",
  "Unsold stock return",
] as const;

export function ReturnProductDialog(props: ReturnProductDialogProps) {
  const { open, onOpenChange } = props;
  const dialogKey = `${props.initialCustomerId || ""}-${props.initialSalesInvoiceId || ""}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <ReturnProductForm key={dialogKey} {...props} /> : null}
    </Dialog>
  );
}

function ReturnProductForm({
  onOpenChange,
  initialCustomerId = "",
  initialCustomerName = "",
  initialSalesInvoiceId = "",
  initialInvoiceNumber = "",
  lockCustomer = false,
  customers: propCustomers,
  catalogProducts: propCatalogProducts,
  customerInvoices: propCustomerInvoices,
  onRecorded,
}: ReturnProductDialogProps) {
  const { toast } = useToast();

  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [salesInvoiceId, setSalesInvoiceId] = useState(initialSalesInvoiceId);
  const [returnDate, setReturnDate] = useState(toISODateInput());
  const [refundMode, setRefundMode] =
    useState<ReturnRefundModeInput>("ADJUST_BALANCE");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const [fetchedCustomers, setFetchedCustomers] = useState<
    ReturnCustomerOption[]
  >([]);
  const [fetchedCatalog, setFetchedCatalog] = useState<
    BillingProductCatalogDTO[]
  >([]);
  const [fetchedInvoicesState, setFetchedInvoicesState] = useState<{
    forCustomerId: string;
    invoices: ReturnInvoiceOption[];
  }>({ forCustomerId: "", invoices: [] });

  const [invoiceState, setInvoiceState] = useState<{
    forInvoiceId: string;
    meta: {
      invoiceNumber: string;
      customerId: string;
      customerName: string;
    } | null;
    items: ReturnableInvoiceVariantDTO[];
  }>({
    forInvoiceId: "",
    meta:
      initialSalesInvoiceId && initialInvoiceNumber
        ? {
            invoiceNumber: initialInvoiceNumber,
            customerId: initialCustomerId,
            customerName: initialCustomerName,
          }
        : null,
    items: [],
  });

  const [directProductId, setDirectProductId] = useState("");
  const [directColor, setDirectColor] = useState("");
  const [rowDrafts, setRowDrafts] = useState<Record<string, ReturnRowDraft>>(
    {}
  );

  const customersList = useMemo(
    () =>
      propCustomers && propCustomers.length > 0
        ? propCustomers
        : fetchedCustomers,
    [propCustomers, fetchedCustomers]
  );

  const catalogList = useMemo(
    () =>
      propCatalogProducts && propCatalogProducts.length > 0
        ? propCatalogProducts
        : fetchedCatalog,
    [propCatalogProducts, fetchedCatalog]
  );

  const usingPropInvoices = Boolean(
    propCustomerInvoices && (!customerId || customerId === initialCustomerId)
  );
  const loadingInvoices =
    Boolean(customerId) &&
    !usingPropInvoices &&
    fetchedInvoicesState.forCustomerId !== customerId;

  const invoicesList = useMemo(() => {
    const src = usingPropInvoices
      ? propCustomerInvoices ?? []
      : fetchedInvoicesState.forCustomerId === customerId
        ? fetchedInvoicesState.invoices
        : [];
    return src.filter((inv) => inv.status === "ISSUED");
  }, [
    usingPropInvoices,
    propCustomerInvoices,
    fetchedInvoicesState,
    customerId,
  ]);

  const loadingInvoiceItems =
    Boolean(salesInvoiceId) && invoiceState.forInvoiceId !== salesInvoiceId;
  const invoiceItems = useMemo(
    () =>
      salesInvoiceId && invoiceState.forInvoiceId === salesInvoiceId
        ? invoiceState.items
        : [],
    [salesInvoiceId, invoiceState]
  );
  const invoiceMeta = useMemo(() => {
    if (!salesInvoiceId) return null;
    if (invoiceState.forInvoiceId === salesInvoiceId && invoiceState.meta) {
      return invoiceState.meta;
    }
    if (salesInvoiceId === initialSalesInvoiceId && initialInvoiceNumber) {
      return {
        invoiceNumber: initialInvoiceNumber,
        customerId: initialCustomerId,
        customerName: initialCustomerName,
      };
    }
    return null;
  }, [
    salesInvoiceId,
    invoiceState,
    initialSalesInvoiceId,
    initialInvoiceNumber,
    initialCustomerId,
    initialCustomerName,
  ]);

  // Lazily load bootstrap customers & products when needed
  useEffect(() => {
    const needCustomers = !lockCustomer && (!propCustomers || propCustomers.length === 0);
    const needCatalog = !propCatalogProducts || propCatalogProducts.length === 0;
    if (!needCustomers && !needCatalog) return;
    if (fetchedCustomers.length > 0 && fetchedCatalog.length > 0) return;

    let cancelled = false;
    void (async () => {
      const res = await fetch("/api/billing/bootstrap", { cache: "no-store" });
      if (!res.ok || cancelled) return;
      const data = await res.json();
      if (cancelled) return;
      if (Array.isArray(data.customers)) {
        setFetchedCustomers(data.customers);
      }
      if (Array.isArray(data.catalogProducts)) {
        setFetchedCatalog(data.catalogProducts);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    lockCustomer,
    propCustomers,
    propCatalogProducts,
    fetchedCustomers.length,
    fetchedCatalog.length,
  ]);

  // Fetch customer's invoices when a customer is picked and propCustomerInvoices isn't provided
  useEffect(() => {
    if (!customerId || usingPropInvoices) return;

    let cancelled = false;
    void (async () => {
      const res = await fetch(
        `/api/billing/invoices?customerId=${encodeURIComponent(customerId)}&limit=40`,
        { cache: "no-store" }
      );
      if (cancelled) return;
      const data = res.ok ? await res.json() : { invoices: [] };
      if (!cancelled) {
        setFetchedInvoicesState({
          forCustomerId: customerId,
          invoices: Array.isArray(data.invoices) ? data.invoices : [],
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [customerId, usingPropInvoices]);

  // Fetch returnable items whenever an invoice is selected
  useEffect(() => {
    if (!salesInvoiceId) return;

    let cancelled = false;
    void (async () => {
      const res = await fetch(
        `/api/sales-returns/returnable?salesInvoiceId=${encodeURIComponent(salesInvoiceId)}`,
        { cache: "no-store" }
      );
      if (cancelled) return;
      const data = res.ok ? await res.json() : null;
      if (cancelled) return;
      setInvoiceState({
        forInvoiceId: salesInvoiceId,
        meta: data
          ? {
              invoiceNumber: data.invoiceNumber,
              customerId: data.customerId,
              customerName: data.customerName,
            }
          : null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      if (data?.customerId) {
        setCustomerId((prev) => prev || data.customerId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [salesInvoiceId]);

  const directProduct = useMemo(
    () => catalogList.find((p) => p._id === directProductId) ?? catalogList[0] ?? null,
    [catalogList, directProductId]
  );

  const directColorOption = useMemo(() => {
    if (!directProduct) return null;
    return (
      directProduct.colors.find((c) => c.color === directColor) ??
      directProduct.colors[0] ??
      null
    );
  }, [directProduct, directColor]);

  function setVariantQty(variantId: string, nextQty: number, maxQty?: number) {
    const clean = Math.max(
      0,
      maxQty !== undefined
        ? Math.min(maxQty, Math.trunc(nextQty) || 0)
        : Math.trunc(nextQty) || 0
    );
    setRowDrafts((prev) => ({
      ...prev,
      [variantId]: {
        qty: clean,
        restockable: prev[variantId]?.restockable ?? true,
        rateOverride: prev[variantId]?.rateOverride,
      },
    }));
  }

  function setVariantRestockable(variantId: string, restockable: boolean) {
    setRowDrafts((prev) => ({
      ...prev,
      [variantId]: {
        qty: prev[variantId]?.qty ?? 0,
        restockable,
        rateOverride: prev[variantId]?.rateOverride,
      },
    }));
  }

  function setVariantRateOverride(variantId: string, rateOverride: string) {
    setRowDrafts((prev) => ({
      ...prev,
      [variantId]: {
        qty: prev[variantId]?.qty ?? 0,
        restockable: prev[variantId]?.restockable ?? true,
        rateOverride,
      },
    }));
  }

  const returnSummary = useMemo(() => {
    let totalPieces = 0;
    let restockPieces = 0;
    let damagedPieces = 0;
    let estimatedPaise = 0;

    if (salesInvoiceId) {
      for (const item of invoiceItems) {
        const draft = rowDrafts[item.productVariantId];
        const qty = draft?.qty ?? 0;
        if (qty <= 0) continue;
        totalPieces += qty;
        if (draft?.restockable ?? true) restockPieces += qty;
        else damagedPieces += qty;
        const unitTotalPaise =
          item.gstRate > 0
            ? Math.round(item.ratePerPiecePaise * (1 + item.gstRate / 100))
            : item.ratePerPiecePaise;
        estimatedPaise += qty * unitTotalPaise;
      }
    } else {
      for (const prod of catalogList) {
        for (const col of prod.colors) {
          for (const v of col.variants) {
            const draft = rowDrafts[v._id];
            const qty = draft?.qty ?? 0;
            if (qty <= 0) continue;
            totalPieces += qty;
            if (draft?.restockable ?? true) restockPieces += qty;
            else damagedPieces += qty;
            const ratePaise =
              draft?.rateOverride !== undefined && draft.rateOverride !== ""
                ? Math.max(0, Math.round(Number(draft.rateOverride || 0) * 100))
                : v.wholesaleRatePaise;
            estimatedPaise += qty * ratePaise;
          }
        }
      }
    }

    return {
      totalPieces,
      restockPieces,
      damagedPieces,
      estimatedPaise,
    };
  }, [salesInvoiceId, invoiceItems, catalogList, rowDrafts]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      toast({
        title: "Reason required",
        description: "Enter a short reason for the returned shirt(s).",
        variant: "error",
      });
      return;
    }

    const effectiveCustomerId = invoiceMeta?.customerId || customerId;
    if (!effectiveCustomerId && !salesInvoiceId) {
      toast({
        title: "Select a customer",
        description: "Choose the retail customer returning the product(s).",
        variant: "error",
      });
      return;
    }

    const pickedItems: Array<{
      productVariantId: string;
      returnedQty: number;
      restockable: boolean;
      ratePerPiece?: number;
    }> = [];

    if (salesInvoiceId) {
      for (const item of invoiceItems) {
        const draft = rowDrafts[item.productVariantId];
        const qty = draft?.qty ?? 0;
        if (qty <= 0) continue;
        pickedItems.push({
          productVariantId: item.productVariantId,
          returnedQty: qty,
          restockable: draft?.restockable ?? true,
        });
      }
    } else {
      for (const prod of catalogList) {
        for (const col of prod.colors) {
          for (const v of col.variants) {
            const draft = rowDrafts[v._id];
            const qty = draft?.qty ?? 0;
            if (qty <= 0) continue;
            const customRate =
              draft?.rateOverride !== undefined && draft.rateOverride !== ""
                ? Math.max(0, Number(draft.rateOverride))
                : undefined;
            pickedItems.push({
              productVariantId: v._id,
              returnedQty: qty,
              restockable: draft?.restockable ?? true,
              ...(customRate !== undefined ? { ratePerPiece: customRate } : {}),
            });
          }
        }
      }
    }

    if (pickedItems.length === 0) {
      toast({
        title: "No returned quantities entered",
        description: "Set return quantity (>= 1) for at least one shirt size.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/sales-returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(effectiveCustomerId ? { customerId: effectiveCustomerId } : {}),
          ...(salesInvoiceId ? { salesInvoiceId } : {}),
          returnDate,
          refundMode,
          reason: cleanReason,
          items: pickedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not record return",
          description: data.error || "Please verify return quantities and details.",
          variant: "error",
        });
        return;
      }

      toast({
        title: `Return ${data.salesReturn.returnNumber} recorded`,
        description: `${data.salesReturn.totalReturnedPieces} pc(s) returned • ${formatPaiseINR(data.salesReturn.totalReturnPaise)}`,
        variant: "success",
      });
      onOpenChange(false);
      onRecorded?.({
        salesReturn: data.salesReturn as SalesReturnDTO,
        customer: data.customer as CustomerDTO,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[#1B679D]" />
            Return Product (Sales Return / Credit Note)
          </DialogTitle>
          <DialogDescription>
            Return sold shirts back into sellable or damaged inventory and automatically adjust the customer&apos;s account ledger.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Customer & Invoice Link */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ret-customer" className="text-xs">
                Retail Customer *
              </Label>
              {lockCustomer || (initialCustomerId && initialCustomerName) ? (
                <div className="flex h-10 items-center rounded-md border border-[#E4ECF2] bg-[#F7FAFC] px-3 text-xs font-semibold text-[#243447]">
                  {invoiceMeta?.customerName || initialCustomerName || "Selected Customer"}
                </div>
              ) : (
                <NativeSelect
                  id="ret-customer"
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setSalesInvoiceId("");
                    setRowDrafts({});
                  }}
                >
                  <option value="">-- Choose Customer --</option>
                  {customersList.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.shopName}
                      {c.phone ? ` • ${c.phone}` : ""}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="ret-invoice" className="text-xs">
                Against Bill / Invoice (Optional)
              </Label>
              <NativeSelect
                id="ret-invoice"
                value={salesInvoiceId}
                disabled={loadingInvoices}
                onChange={(e) => {
                  setSalesInvoiceId(e.target.value);
                  setRowDrafts({});
                }}
              >
                <option value="">
                  Direct / Catalog Product Return (No Invoice)
                </option>
                {initialSalesInvoiceId &&
                  !invoicesList.some((i) => i._id === initialSalesInvoiceId) && (
                    <option value={initialSalesInvoiceId}>
                      {initialInvoiceNumber || "Selected Invoice"}
                    </option>
                  )}
                {invoicesList.map((inv) => (
                  <option key={inv._id} value={inv._id}>
                    {inv.invoiceNumber} • {formatDate(inv.invoiceDate)} •{" "}
                    {formatPaiseINR(inv.grandTotalPaise)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {/* Items Selection Area */}
          {salesInvoiceId ? (
            <div className="space-y-2.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#243447]">
                  Invoice Items{" "}
                  {invoiceMeta?.invoiceNumber
                    ? `(${invoiceMeta.invoiceNumber})`
                    : ""}
                </span>
                {invoiceItems.some((i) => i.returnableQty > 0) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-white px-2 text-[11px]"
                    onClick={() => {
                      const next: Record<string, ReturnRowDraft> = {};
                      for (const it of invoiceItems) {
                        if (it.returnableQty > 0) {
                          next[it.productVariantId] = {
                            qty: it.returnableQty,
                            restockable:
                              rowDrafts[it.productVariantId]?.restockable ?? true,
                          };
                        }
                      }
                      setRowDrafts(next);
                    }}
                  >
                    Return All Remaining
                  </Button>
                )}
              </div>

              {loadingInvoiceItems ? (
                <p className="py-4 text-center text-xs text-[#718096]">
                  Loading returnable invoice items...
                </p>
              ) : invoiceItems.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#718096]">
                  No returnable shirt items found on this invoice.
                </p>
              ) : (
                <div className="space-y-2">
                  {invoiceItems.map((item) => {
                    const draft = rowDrafts[item.productVariantId];
                    const qty = draft?.qty ?? 0;
                    const restockable = draft?.restockable ?? true;
                    const depleted = item.returnableQty <= 0;
                    return (
                      <div
                        key={item.productVariantId}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2.5 text-xs ${
                          qty > 0
                            ? "border-[#2787C9] bg-[#EAF5FC]/25"
                            : "border-[#E4ECF2]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#243447]">
                            {item.productName} ({item.styleCode}) — {item.color}{" "}
                            • Size {item.size}
                          </p>
                          <p className="text-[11px] text-[#718096] tabular-nums">
                            {item.sku} • Sold: {item.soldQty} pcs
                            {item.alreadyReturnedQty > 0
                              ? ` • Returned: ${item.alreadyReturnedQty} pcs`
                              : ""}{" "}
                            • Avail to Return:{" "}
                            <strong className="text-[#1B679D]">
                              {item.returnableQty}
                            </strong>{" "}
                            • {formatPaiseINR(item.ratePerPiecePaise)}/pc
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <NativeSelect
                            aria-label={`Condition for ${item.sku}`}
                            disabled={depleted}
                            value={restockable ? "RESTOCK" : "DAMAGED"}
                            onChange={(e) =>
                              setVariantRestockable(
                                item.productVariantId,
                                e.target.value === "RESTOCK"
                              )
                            }
                            className="h-8 w-auto text-[11px]"
                          >
                            <option value="RESTOCK">Restock (Sellable)</option>
                            <option value="DAMAGED">Damaged (Defective)</option>
                          </NativeSelect>

                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={depleted || qty <= 0}
                              onClick={() =>
                                setVariantQty(
                                  item.productVariantId,
                                  qty - 1,
                                  item.returnableQty
                                )
                              }
                              className="h-8 w-8"
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <Input
                              type="number"
                              min={0}
                              max={item.returnableQty}
                              disabled={depleted}
                              aria-label={`Return qty for ${item.sku}`}
                              value={qty}
                              onChange={(e) =>
                                setVariantQty(
                                  item.productVariantId,
                                  parseInt(e.target.value || "0", 10) || 0,
                                  item.returnableQty
                                )
                              }
                              className="h-8 w-14 text-center text-xs font-semibold tabular-nums"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={depleted || qty >= item.returnableQty}
                              onClick={() =>
                                setVariantQty(
                                  item.productVariantId,
                                  qty + 1,
                                  item.returnableQty
                                )
                              }
                              className="h-8 w-8"
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Select Shirt Product</Label>
                  <NativeSelect
                    value={directProduct?._id ?? ""}
                    onChange={(e) => {
                      const prod = catalogList.find(
                        (p) => p._id === e.target.value
                      );
                      setDirectProductId(e.target.value);
                      setDirectColor(prod?.colors[0]?.color ?? "");
                    }}
                    className="bg-white text-xs"
                  >
                    {catalogList.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.styleCode} — {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Colour</Label>
                  <NativeSelect
                    value={directColorOption?.color ?? ""}
                    onChange={(e) => setDirectColor(e.target.value)}
                    className="bg-white text-xs"
                  >
                    {(directProduct?.colors ?? []).map((c) => (
                      <option key={c.color} value={c.color}>
                        {c.color} ({c.totalStockPieces} pcs)
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              {directColorOption && (
                <div className="space-y-1.5">
                  {directColorOption.variants.map((v) => {
                    const draft = rowDrafts[v._id];
                    const qty = draft?.qty ?? 0;
                    const restockable = draft?.restockable ?? true;
                    const rateStr =
                      draft?.rateOverride ?? String(paiseToRupees(v.wholesaleRatePaise));
                    return (
                      <div
                        key={v._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4ECF2] bg-white p-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-[#243447]">
                            Size {v.size}
                          </span>{" "}
                          <span className="font-mono text-[11px] text-[#718096]">
                            ({v.sku})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-[#718096]">
                              ₹
                            </span>
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              aria-label={`Return rate for ${v.sku}`}
                              value={rateStr}
                              onChange={(e) =>
                                setVariantRateOverride(v._id, e.target.value)
                              }
                              className="h-8 w-20 text-right text-xs tabular-nums"
                            />
                          </div>
                          <NativeSelect
                            aria-label={`Condition for ${v.sku}`}
                            value={restockable ? "RESTOCK" : "DAMAGED"}
                            onChange={(e) =>
                              setVariantRestockable(
                                v._id,
                                e.target.value === "RESTOCK"
                              )
                            }
                            className="h-8 w-auto text-[11px]"
                          >
                            <option value="RESTOCK">Restock (Sellable)</option>
                            <option value="DAMAGED">Damaged</option>
                          </NativeSelect>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={qty <= 0}
                              onClick={() => setVariantQty(v._id, qty - 1)}
                              className="h-8 w-8"
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <Input
                              type="number"
                              min={0}
                              aria-label={`Return qty for ${v.sku}`}
                              value={qty}
                              onChange={(e) =>
                                setVariantQty(
                                  v._id,
                                  parseInt(e.target.value || "0", 10) || 0
                                )
                              }
                              className="h-8 w-14 text-center text-xs font-semibold tabular-nums"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              onClick={() => setVariantQty(v._id, qty + 1)}
                              className="h-8 w-8"
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Return Date, Settlement Mode & Reason */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ret-date" className="text-xs">
                Return Date *
              </Label>
              <Input
                id="ret-date"
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ret-mode" className="text-xs">
                Credit / Refund Mode *
              </Label>
              <NativeSelect
                id="ret-mode"
                value={refundMode}
                onChange={(e) =>
                  setRefundMode(e.target.value as ReturnRefundModeInput)
                }
              >
                <option value="ADJUST_BALANCE">
                  Adjust in Customer Balance (Credit Note)
                </option>
                <option value="CASH">Cash Refund Paid to Customer</option>
                <option value="UPI">UPI Refund Paid to Customer</option>
                <option value="BANK_TRANSFER">Bank Transfer Refund</option>
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="ret-reason" className="text-xs">
                Return Reason *
              </Label>
              <div className="flex flex-wrap gap-1">
                {REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(preset)}
                    className="cursor-pointer rounded border border-[#E4ECF2] bg-[#F7FAFC] px-2 py-0.5 text-[11px] text-[#556477] hover:border-[#2787C9] hover:bg-[#EAF5FC] hover:text-[#1B679D]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <Input
              id="ret-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Size M->L exchange or stitching defect..."
            />
          </div>

          {/* Live Return Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BFE0F5] bg-[#EAF5FC]/55 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[#1B679D]">
              <PackageCheck className="h-4 w-4 shrink-0" />
              <span className="font-semibold">
                {returnSummary.totalPieces} shirt pc(s) selected
              </span>
              {returnSummary.restockPieces > 0 && (
                <Badge variant="success" className="text-[10px]">
                  +{returnSummary.restockPieces} Restock
                </Badge>
              )}
              {returnSummary.damagedPieces > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  {returnSummary.damagedPieces} Damaged
                </Badge>
              )}
            </div>
            <div className="font-bold tabular-nums text-[#243447]">
              Est. Value: {formatPaiseINR(returnSummary.estimatedPaise)}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || returnSummary.totalPieces === 0}
            >
              {saving ? "Recording Return..." : "Confirm Product Return"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
  );
}
