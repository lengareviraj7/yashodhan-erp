"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  Layers,
  Minus,
  Package,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Shirt,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { InvoicePrintView } from "@/components/billing/invoice-print-view";
import { ReturnProductDialog } from "@/components/billing/return-product-dialog";
import { RestoreInvoiceDialog } from "@/components/billing/restore-invoice-dialog";
import { SendWhatsAppButton } from "@/components/whatsapp/send-whatsapp-button";
import {
  calculateWholesaleInvoicePaise,
  normalizePhoneForMatch,
  type BillingDiscountType,
} from "@/lib/domain/product-pricing";
import { buildTaxSelectOptions } from "@/lib/domain/settings-defaults";
import { hasPermission } from "@/lib/auth/permissions";
import {
  formatDate,
  formatPaiseINR,
  paiseToRupees,
  rupeesToPaise,
  toISODateInput,
} from "@/lib/format";
import type { UserRole } from "@/types/next-auth";
import type { CustomerDTO } from "@/services/customer.service";
import type {
  BillingBootstrapDTO,
  BillingCustomerOptionDTO,
  SalesInvoiceDTO,
} from "@/services/billing.service";
import type { SalesReturnDTO } from "@/services/sales-return.service";

interface BillingClientProps {
  userRole: UserRole;
  initialBootstrap: BillingBootstrapDTO;
  initialInvoices: SalesInvoiceDTO[];
  initialSummary: {
    totalInvoices: number;
    totalBilledPaise: number;
    totalCollectedPaise: number;
    totalPendingPaise: number;
    totalPieces: number;
  };
  initialReturns?: SalesReturnDTO[];
  initialReturnSummary?: {
    totalReturns: number;
    totalReturnedPieces: number;
    totalReturnPaise: number;
  };
}

interface DraftSetLine {
  uid: string;
  sizeSetId: string;
  setCode: string;
  setName: string;
  productStyleId: string;
  styleCode: string;
  productName: string;
  color: string;
  setCount: number;
  setRatePaise: number;
  gstRate: number;
  discountType: BillingDiscountType;
  discountValue: number;
  variantBreakdown: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    qtyPerSet: number;
    ratePerPiecePaise: number;
    costPerPiecePaise: number;
  }>;
}

interface DraftLooseLine {
  uid: string;
  productVariantId: string;
  productStyleId: string;
  sku: string;
  styleCode: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  ratePerPiecePaise: number;
  costPerPiecePaise: number;
  gstRate: number;
  discountType: BillingDiscountType;
  discountValue: number;
}

type PaymentModeInput = "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE" | "CREDIT";

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `inv-${crypto.randomUUID()}`;
  }
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function addDaysISO(baseDate: string, days: number): string {
  const d = new Date(baseDate || toISODateInput());
  if (Number.isNaN(d.getTime())) return toISODateInput();
  d.setUTCDate(d.getUTCDate() + Math.max(0, days));
  return d.toISOString().slice(0, 10);
}

function scaleFixedDiscountRupees(params: {
  oldDiscountRupees: number;
  oldQty: number;
  nextQty: number;
  newGrossPaise: number;
}): number {
  const oldDiscPaise = rupeesToPaise(params.oldDiscountRupees);
  if (oldDiscPaise <= 0 || params.newGrossPaise <= 0) return 0;
  const scaled = Math.round(
    (oldDiscPaise * params.nextQty) / Math.max(1, params.oldQty)
  );
  return paiseToRupees(Math.min(params.newGrossPaise, Math.max(0, scaled)));
}

async function safeReadJson<T>(
  res: Response
): Promise<{ data: T | null; parseError: string | null }> {
  try {
    const text = await res.text();
    if (!text.trim()) {
      return {
        data: null,
        parseError: `Server returned an empty response (HTTP ${res.status}).`,
      };
    }
    return { data: JSON.parse(text) as T, parseError: null };
  } catch {
    return {
      data: null,
      parseError: `Server returned an unreadable response (HTTP ${res.status}). Check your connection and try again.`,
    };
  }
}

export function BillingClient({
  userRole,
  initialBootstrap,
  initialInvoices,
  initialSummary,
  initialReturns = [],
  initialReturnSummary = {
    totalReturns: 0,
    totalReturnedPieces: 0,
    totalReturnPaise: 0,
  },
}: BillingClientProps) {
  const { toast } = useToast();
  const canCreateBill = hasPermission(userRole, "billing:create");
  const canManageCustomers = hasPermission(userRole, "customers:manage");
  const canRestoreBill = hasPermission(userRole, "financial:modify");

  const [bootstrap, setBootstrap] = useState<BillingBootstrapDTO>(initialBootstrap);
  const [invoices, setInvoices] = useState<SalesInvoiceDTO[]>(initialInvoices);
  const [invoiceSummary, setInvoiceSummary] = useState(initialSummary);
  const [salesReturns, setSalesReturns] =
    useState<SalesReturnDTO[]>(initialReturns);
  const [returnSummary, setReturnSummary] = useState(initialReturnSummary);
  const [returnOpen, setReturnOpen] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<SalesInvoiceDTO | null>(
    null
  );
  const [returnPrefill, setReturnPrefill] = useState<{
    customerId?: string;
    customerName?: string;
    salesInvoiceId?: string;
    invoiceNumber?: string;
  }>({});

  const [activeTab, setActiveTab] = useState<string>(
    canCreateBill ? "pos" : "history"
  );

  // Invoice header state
  const [invoiceDate, setInvoiceDate] = useState<string>(toISODateInput());
  const initialCustomer =
    bootstrap.customers.find((c) => c._id === bootstrap.initialCustomerId) ??
    null;
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    initialCustomer?._id ?? ""
  );
  const [dueDate, setDueDate] = useState<string>(
    addDaysISO(
      toISODateInput(),
      initialCustomer?.paymentTermsDays ?? bootstrap.shopSettings.defaultCreditDays
    )
  );
  const [isInterState, setIsInterState] = useState<boolean>(
    initialCustomer
      ? Boolean(
          initialCustomer.stateCode &&
            bootstrap.shopSettings.stateCode &&
            initialCustomer.stateCode !== bootstrap.shopSettings.stateCode
        )
      : false
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [customerMode, setCustomerMode] = useState<"existing" | "new">(
    "existing"
  );
  const [billCustomerName, setBillCustomerName] = useState<string>(
    initialCustomer?.shopName ?? ""
  );
  const [billCustomerAddress, setBillCustomerAddress] = useState<string>(() =>
    initialCustomer
      ? [
          initialCustomer.address,
          initialCustomer.village,
          initialCustomer.city,
          initialCustomer.district,
        ]
          .filter(Boolean)
          .join(", ")
      : ""
  );
  const [billCustomerGstin, setBillCustomerGstin] = useState<string>(
    initialCustomer?.gstin ?? ""
  );
  const [billCustomerPhone, setBillCustomerPhone] = useState<string>(
    initialCustomer?.phone ?? ""
  );
  const [billPlace, setBillPlace] = useState<string>(
    initialCustomer?.village ||
      initialCustomer?.city ||
      bootstrap.shopSettings.city ||
      bootstrap.shopSettings.village ||
      "Tasgaon"
  );

  // Product / Item builder state
  const [productSearch, setProductSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string>(
    bootstrap.catalogProducts[0]?._id ?? ""
  );
  const [selectedColor, setSelectedColor] = useState<string>(
    bootstrap.catalogProducts[0]?.colors[0]?.color ?? ""
  );
  const [selectedSetColors, setSelectedSetColors] = useState<string[]>(() =>
    bootstrap.catalogProducts[0]?.colors[0]?.color
      ? [bootstrap.catalogProducts[0].colors[0].color]
      : []
  );
  const [setCountsByColor, setSetCountsByColor] = useState<
    Record<string, string>
  >({});
  const [saleMode, setSaleMode] = useState<"SET" | "LOOSE">(() => {
    const firstProd = bootstrap.catalogProducts[0];
    if (!firstProd) return "SET";
    return firstProd.colors.some((c) => c.sizeSets.length > 0) ? "SET" : "LOOSE";
  });

  // Type 1: Size Set builder state
  const [selectedSizeSetId, setSelectedSizeSetId] = useState<string>(
    bootstrap.catalogProducts[0]?.colors[0]?.sizeSets[0]?._id ?? ""
  );
  const [setCountInput, setSetCountInput] = useState<string>("1");
  const [setDiscountType, setSetDiscountType] =
    useState<BillingDiscountType>("NONE");
  const [setDiscountValue, setSetDiscountValue] = useState<string>("0");
  const [setGstOverride, setSetGstOverride] = useState<string>("");

  // Type 2: Loose Size builder state
  const [looseQtyInputs, setLooseQtyInputs] = useState<Record<string, string>>(
    {}
  );
  const [looseDiscountType, setLooseDiscountType] =
    useState<BillingDiscountType>("NONE");
  const [looseDiscountValue, setLooseDiscountValue] = useState<string>("0");
  const [looseGstOverride, setLooseGstOverride] = useState<string>("");

  // Bill cart & summary state
  const [setCart, setSetCart] = useState<DraftSetLine[]>([]);
  const [looseCart, setLooseCart] = useState<DraftLooseLine[]>([]);
  const [billDiscountType, setBillDiscountType] =
    useState<BillingDiscountType>("NONE");
  const [billDiscountValue, setBillDiscountValue] = useState<string>("0");

  // Payment state
  const [paymentMode, setPaymentMode] = useState<PaymentModeInput>(
    () => bootstrap.shopSettings.defaultPaymentMethod ?? "CASH"
  );
  const [amountReceivedInput, setAmountReceivedInput] = useState<string>("");
  const [referenceNo, setReferenceNo] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [receivedBy, setReceivedBy] = useState<string>("");

  // Save & confirmation state
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    makeIdempotencyKey()
  );
  const [saving, setSaving] = useState(false);
  const [confirmedInvoice, setConfirmedInvoice] =
    useState<SalesInvoiceDTO | null>(null);

  // Invoice History filters
  const [histSearch, setHistSearch] = useState("");
  const [histPaymentStatus, setHistPaymentStatus] = useState("ALL");
  const [histPaymentMode, setHistPaymentMode] = useState("ALL");
  const [histLoading, setHistLoading] = useState(false);

  const selectedCustomer = useMemo(
    () =>
      bootstrap.customers.find((c) => c._id === selectedCustomerId) ?? null,
    [bootstrap.customers, selectedCustomerId]
  );

  const duplicatePhoneCustomer = useMemo(() => {
    if (customerMode !== "new") return null;
    const targetDigits = normalizePhoneForMatch(billCustomerPhone);
    if (targetDigits.length < 6) return null;
    return (
      bootstrap.customers.find(
        (c) => normalizePhoneForMatch(c.phone || "") === targetDigits
      ) ?? null
    );
  }, [customerMode, billCustomerPhone, bootstrap.customers]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return bootstrap.customers.slice(0, 12);
    return bootstrap.customers
      .filter(
        (c) =>
          c.shopName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.village.toLowerCase().includes(q) ||
          c.ownerName.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [bootstrap.customers, customerSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return bootstrap.catalogProducts;
    return bootstrap.catalogProducts.filter((p) => {
      if (
        p.name.toLowerCase().includes(q) ||
        p.styleCode.toLowerCase().includes(q) ||
        p.fabricType.toLowerCase().includes(q)
      ) {
        return true;
      }
      return p.colors.some(
        (c) =>
          c.color.toLowerCase().includes(q) ||
          c.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [bootstrap.catalogProducts, productSearch]);

  const activeProduct = useMemo(
    () =>
      bootstrap.catalogProducts.find((p) => p._id === selectedProductId) ??
      filteredProducts[0] ??
      null,
    [bootstrap.catalogProducts, filteredProducts, selectedProductId]
  );

  const activeColorOption = useMemo(() => {
    if (!activeProduct) return null;
    return (
      activeProduct.colors.find((c) => c.color === selectedColor) ??
      activeProduct.colors[0] ??
      null
    );
  }, [activeProduct, selectedColor]);

  const activeSetColorOptions = useMemo(() => {
    if (!activeProduct) return [];
    const selectedLookup = new Set(
      selectedSetColors.map((c) => c.toLowerCase())
    );
    const matched = activeProduct.colors.filter((c) =>
      selectedLookup.has(c.color.toLowerCase())
    );
    if (matched.length > 0) return matched;
    return activeColorOption ? [activeColorOption] : [];
  }, [activeProduct, selectedSetColors, activeColorOption]);

  const availableSetTemplates = useMemo(() => {
    const byName = new Map<
      string,
      (typeof activeSetColorOptions)[number]["sizeSets"][number]
    >();
    const orderedColors = activeColorOption
      ? [
          activeColorOption,
          ...activeSetColorOptions.filter(
            (c) => c.color !== activeColorOption.color
          ),
        ]
      : activeSetColorOptions;
    for (const cOpt of orderedColors) {
      for (const s of cOpt.sizeSets) {
        const key = s.setName.trim().toLowerCase();
        if (!byName.has(key)) {
          byName.set(key, s);
        }
      }
    }
    return Array.from(byName.values());
  }, [activeColorOption, activeSetColorOptions]);

  const activeSizeSet = useMemo(() => {
    if (availableSetTemplates.length === 0) return null;
    const direct = availableSetTemplates.find(
      (s) => s._id === selectedSizeSetId
    );
    if (direct) return direct;
    // Match by setName if selectedSizeSetId belongs to another colour
    for (const cOpt of activeProduct?.colors ?? []) {
      const byId = cOpt.sizeSets.find((s) => s._id === selectedSizeSetId);
      if (byId) {
        const byName = availableSetTemplates.find(
          (t) =>
            t.setName.trim().toLowerCase() === byId.setName.trim().toLowerCase()
        );
        if (byName) return byName;
      }
    }
    return availableSetTemplates[0] ?? null;
  }, [availableSetTemplates, activeProduct, selectedSizeSetId]);

  // Queued quantities currently in cart by variantId (so stock limits always combine Set + Loose demand!)
  const queuedQtyByVariantId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const sl of setCart) {
      for (const vb of sl.variantBreakdown) {
        map[vb.productVariantId] =
          (map[vb.productVariantId] ?? 0) + vb.qtyPerSet * sl.setCount;
      }
    }
    for (const ll of looseCart) {
      map[ll.productVariantId] =
        (map[ll.productVariantId] ?? 0) + ll.quantity;
    }
    return map;
  }, [setCart, looseCart]);

  const variantStockById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of bootstrap.catalogProducts) {
      for (const c of p.colors) {
        for (const v of c.variants) {
          map[v._id] = v.currentStock;
        }
      }
    }
    return map;
  }, [bootstrap.catalogProducts]);

  // Authoritative formula mirror for instant POS preview (server still recalculates on POST)
  const billPreview = useMemo<{
    calc: ReturnType<typeof calculateWholesaleInvoicePaise> | null;
    error: string | null;
  }>(() => {
    if (setCart.length === 0 && looseCart.length === 0) {
      return { calc: null, error: null };
    }
    try {
      return {
        calc: calculateWholesaleInvoicePaise({
          gstEnabled: bootstrap.shopSettings.gstEnabled,
          taxMode: bootstrap.shopSettings.taxMode,
          roundOffEnabled: bootstrap.shopSettings.roundOffEnabled,
          isInterState,
          sizeSetLines: setCart,
          looseLines: looseCart,
          billDiscountType,
          billDiscountValue: Number(billDiscountValue || 0),
        }),
        error: null,
      };
    } catch (err) {
      return {
        calc: null,
        error:
          err instanceof Error
            ? err.message
            : "Invalid discount configuration. Please review discount values.",
      };
    }
  }, [
    setCart,
    looseCart,
    bootstrap.shopSettings.gstEnabled,
    bootstrap.shopSettings.taxMode,
    bootstrap.shopSettings.roundOffEnabled,
    isInterState,
    billDiscountType,
    billDiscountValue,
  ]);
  const billCalculation = billPreview.calc;
  const billCalculationError = billPreview.error;

  const grandTotalPaise = billCalculation?.grandTotalPaise ?? 0;
  const amountReceivedPaise =
    paymentMode === "CREDIT"
      ? 0
      : Math.max(0, rupeesToPaise(Number(amountReceivedInput || 0)));
  const balanceDuePaise = grandTotalPaise - amountReceivedPaise;

  function formatCustomerDisplayAddress(c: BillingCustomerOptionDTO): string {
    const parts: string[] = [];
    for (const raw of [c.address, c.village, c.city, c.district]) {
      const clean = (raw || "").trim();
      if (!clean) continue;
      if (
        !parts.some((p) => p.toLowerCase() === clean.toLowerCase()) &&
        !parts.some((p) => p.toLowerCase().includes(clean.toLowerCase()))
      ) {
        parts.push(clean);
      }
    }
    return parts.join(", ");
  }

  function handleSelectCustomer(c: BillingCustomerOptionDTO) {
    setCustomerMode("existing");
    setSelectedCustomerId(c._id);
    setBillCustomerName(c.shopName);
    setBillCustomerAddress(formatCustomerDisplayAddress(c));
    setBillCustomerGstin(c.gstin || "");
    setBillCustomerPhone(c.phone || "");
    setBillPlace(
      c.village ||
        c.city ||
        bootstrap.shopSettings.city ||
        bootstrap.shopSettings.village ||
        "Tasgaon"
    );
    setDueDate(
      addDaysISO(
        invoiceDate,
        c.paymentTermsDays ?? bootstrap.shopSettings.defaultCreditDays
      )
    );
    setIsInterState(
      Boolean(
        c.stateCode &&
          bootstrap.shopSettings.stateCode &&
          c.stateCode.trim() !== bootstrap.shopSettings.stateCode.trim()
      )
    );
  }

  function handleSwitchCustomerMode(mode: "existing" | "new") {
    setCustomerMode(mode);
    if (mode === "new") {
      setSelectedCustomerId("");
      setBillCustomerName("");
      setBillCustomerAddress("");
      setBillCustomerGstin("");
      setBillCustomerPhone("");
      setBillPlace(
        bootstrap.shopSettings.city ||
          bootstrap.shopSettings.village ||
          "Tasgaon"
      );
      setIsInterState(false);
    }
  }

  function handleSelectProduct(productId: string) {
    const prod = bootstrap.catalogProducts.find((p) => p._id === productId);
    setSelectedProductId(productId);
    if (prod && prod.colors.length > 0) {
      const q = productSearch.trim().toLowerCase();
      const matchedColor = q
        ? prod.colors.find(
            (c) =>
              c.color.toLowerCase().includes(q) ||
              c.variants.some((v) => v.sku.toLowerCase().includes(q))
          )
        : undefined;
      const targetColor =
        matchedColor ??
        prod.colors.find((c) => c.sizeSets.length > 0) ??
        prod.colors[0];
      setSelectedColor(targetColor.color);
      setSelectedSetColors([targetColor.color]);
      setSetCountsByColor({});
      setSelectedSizeSetId(targetColor.sizeSets[0]?._id ?? "");
      if (!prod.colors.some((c) => c.sizeSets.length > 0)) {
        setSaleMode("LOOSE");
      }
      setLooseQtyInputs({});
    }
  }

  function handleSelectColor(colorName: string) {
    const colorObj = activeProduct?.colors.find((c) => c.color === colorName);
    if (saleMode === "LOOSE") {
      setSelectedColor(colorName);
      setSelectedSetColors([colorName]);
      setSelectedSizeSetId(colorObj?.sizeSets[0]?._id ?? "");
      setLooseQtyInputs({});
      return;
    }

    // In Complete Size Set mode, allow toggling multiple colours
    if (colorObj && colorObj.sizeSets.length === 0) {
      setSelectedColor(colorName);
      setLooseQtyInputs({});
      toast({
        title: `No Size Set on ${colorName}`,
        description: `Create a Size Set for ${colorName} or switch to Type 2: Loose Size Sale.`,
        variant: "info",
      });
      return;
    }

    const exists = selectedSetColors.some(
      (c) => c.toLowerCase() === colorName.toLowerCase()
    );
    if (exists) {
      if (selectedSetColors.length === 1) {
        return;
      }
      const next = selectedSetColors.filter(
        (c) => c.toLowerCase() !== colorName.toLowerCase()
      );
      setSelectedSetColors(next);
      setSetCountsByColor((prev) => {
        if (next.length <= 1) return {};
        const copy = { ...prev };
        for (const k of Object.keys(copy)) {
          if (k.toLowerCase() === colorName.toLowerCase()) {
            delete copy[k];
          }
        }
        return copy;
      });
      if (selectedColor.toLowerCase() === colorName.toLowerCase()) {
        const nextPrimary = activeProduct?.colors.find(
          (c) => c.color.toLowerCase() === next[0]?.toLowerCase()
        );
        if (nextPrimary) {
          setSelectedColor(nextPrimary.color);
          setSelectedSizeSetId(nextPrimary.sizeSets[0]?._id ?? "");
        }
      }
    } else {
      const next = [...selectedSetColors, colorName];
      setSelectedSetColors(next);
      setSelectedColor(colorName);
      if (!activeSizeSet && colorObj?.sizeSets[0]) {
        setSelectedSizeSetId(colorObj.sizeSets[0]._id);
      }
    }
  }

  const compatibleSetColorNames = useMemo(() => {
    if (!activeProduct) return [];
    const targetName = activeSizeSet?.setName.trim().toLowerCase();
    return activeProduct.colors
      .filter((c) =>
        targetName
          ? c.sizeSets.some(
              (s) => s.setName.trim().toLowerCase() === targetName
            )
          : c.sizeSets.length > 0
      )
      .map((c) => c.color);
  }, [activeProduct, activeSizeSet]);

  function handleSelectAllSetColors() {
    if (!activeProduct || compatibleSetColorNames.length === 0) return;
    setSelectedSetColors(compatibleSetColorNames);
    if (
      !compatibleSetColorNames.some(
        (c) => c.toLowerCase() === selectedColor.toLowerCase()
      )
    ) {
      setSelectedColor(compatibleSetColorNames[0]);
      const firstOpt = activeProduct.colors.find(
        (c) => c.color === compatibleSetColorNames[0]
      );
      if (!activeSizeSet && firstOpt?.sizeSets[0]) {
        setSelectedSizeSetId(firstOpt.sizeSets[0]._id);
      }
    }
  }

  function handleResetSingleSetColor() {
    if (!activeProduct) return;
    const primary =
      activeSetColorOptions.find((c) => c.sizeSets.length > 0)?.color ??
      activeColorOption?.color ??
      activeProduct.colors[0]?.color ??
      "";
    if (!primary) return;
    setSelectedSetColors([primary]);
    setSelectedColor(primary);
    setSetCountsByColor({});
  }

  function handleProductSearchChange(val: string) {
    setProductSearch(val);
    const q = val.trim().toLowerCase();
    if (!q) return;
    // Fast-path: if exact SKU match, auto-focus that product & color
    for (const p of bootstrap.catalogProducts) {
      for (const c of p.colors) {
        const skuMatch = c.variants.find((v) => v.sku.toLowerCase() === q);
        if (skuMatch) {
          setSelectedProductId(p._id);
          setSelectedColor(c.color);
          setSelectedSetColors([c.color]);
          setSetCountsByColor({});
          setSelectedSizeSetId(c.sizeSets[0]?._id ?? "");
          return;
        }
      }
    }
  }

  const parsedSetCount = Math.max(0, Math.trunc(Number(setCountInput || 0)));

  // Per-selected-colour resolved size set & remaining availability (accounting for cart!)
  const selectedSetRows = useMemo(() => {
    if (!activeSizeSet) return [];
    const targetName = activeSizeSet.setName.trim().toLowerCase();
    return activeSetColorOptions.map((colorOpt) => {
      const matchedSet =
        colorOpt.sizeSets.find(
          (s) => s.setName.trim().toLowerCase() === targetName
        ) ?? null;

      let remainingSets = 0;
      if (matchedSet) {
        let minSets = Number.POSITIVE_INFINITY;
        for (const item of matchedSet.items) {
          const remainingPieces = Math.max(
            0,
            item.currentStock -
              (queuedQtyByVariantId[item.productVariantId] ?? 0)
          );
          const possible = Math.floor(
            remainingPieces / Math.max(1, item.qty)
          );
          if (possible < minSets) minSets = possible;
        }
        remainingSets = Number.isFinite(minSets) ? minSets : 0;
      }

      const rawCount =
        activeSetColorOptions.length > 1
          ? (setCountsByColor[colorOpt.color] ?? setCountInput)
          : setCountInput;
      const requestedSets = Math.max(0, Math.trunc(Number(rawCount || 0)));
      const lineGrossPaise = matchedSet
        ? matchedSet.finalSetPricePaise * requestedSets
        : 0;

      return {
        colorOpt,
        matchedSet,
        remainingSets,
        rawCount,
        requestedSets,
        lineGrossPaise,
        isValid:
          Boolean(matchedSet) &&
          requestedSets >= 1 &&
          requestedSets <= remainingSets,
      };
    });
  }, [
    activeSizeSet,
    activeSetColorOptions,
    queuedQtyByVariantId,
    setCountsByColor,
    setCountInput,
  ]);

  const activeSetRemainingSets = useMemo(() => {
    if (selectedSetRows.length === 0) return 0;
    const first = selectedSetRows[0];
    return first?.remainingSets ?? 0;
  }, [selectedSetRows]);

  const multiSetSummary = useMemo(() => {
    let totalSets = 0;
    let totalPieces = 0;
    let totalGrossPaise = 0;
    let validColors = 0;
    let hasInvalid = false;

    for (const row of selectedSetRows) {
      if (!row.matchedSet) {
        hasInvalid = true;
        continue;
      }
      if (row.requestedSets < 1 || row.requestedSets > row.remainingSets) {
        hasInvalid = true;
      } else {
        validColors += 1;
      }
      totalSets += row.requestedSets;
      totalPieces += row.requestedSets * row.matchedSet.totalShirtsPerSet;
      totalGrossPaise += row.lineGrossPaise;
    }

    return {
      totalSets,
      totalPieces,
      totalGrossPaise,
      validColors,
      hasInvalid,
    };
  }, [selectedSetRows]);
  const effectiveSetGst = bootstrap.shopSettings.gstEnabled
    ? setGstOverride !== ""
      ? Number(setGstOverride)
      : (activeProduct?.gstRate ?? bootstrap.shopSettings.defaultGstRate)
    : 0;

  const effectiveLooseGst = bootstrap.shopSettings.gstEnabled
    ? looseGstOverride !== ""
      ? Number(looseGstOverride)
      : (activeProduct?.gstRate ?? bootstrap.shopSettings.defaultGstRate)
    : 0;

  function syncPaymentAmountIfNeeded(
    nextSetCart: DraftSetLine[],
    nextLooseCart: DraftLooseLine[],
    nextMode: PaymentModeInput = paymentMode
  ) {
    if (nextMode === "CREDIT") return;
    if (nextSetCart.length === 0 && nextLooseCart.length === 0) {
      setAmountReceivedInput("");
      return;
    }
    try {
      const nextCalc = calculateWholesaleInvoicePaise({
        gstEnabled: bootstrap.shopSettings.gstEnabled,
        taxMode: bootstrap.shopSettings.taxMode,
        roundOffEnabled: bootstrap.shopSettings.roundOffEnabled,
        isInterState,
        sizeSetLines: nextSetCart,
        looseLines: nextLooseCart,
        billDiscountType,
        billDiscountValue: Number(billDiscountValue || 0),
      });
      // Auto-keep full pay synced when user hasn't entered a custom partial amount
      const currentPrevTotal = billCalculation?.grandTotalPaise ?? 0;
      const currentInputPaise = rupeesToPaise(Number(amountReceivedInput || 0));
      if (!amountReceivedInput || currentInputPaise === currentPrevTotal) {
        setAmountReceivedInput(String(paiseToRupees(nextCalc.grandTotalPaise)));
      }
    } catch {
      // ignore invalid discount draft during edit
    }
  }

  function handleAddSizeSet() {
    if (!activeProduct || !activeSizeSet || selectedSetRows.length === 0) return;

    const validRows: Array<{
      color: string;
      sizeSet: NonNullable<(typeof selectedSetRows)[number]["matchedSet"]>;
      setCount: number;
      lineGrossPaise: number;
    }> = [];

    for (const row of selectedSetRows) {
      if (!row.matchedSet) {
        toast({
          title: `Size set unavailable for ${row.colorOpt.color}`,
          description: `"${activeSizeSet.setName}" does not match all active sizes in ${row.colorOpt.color}. Deselect ${row.colorOpt.color} or switch to Loose Size Sale.`,
          variant: "error",
        });
        return;
      }
      if (row.requestedSets < 1) {
        toast({
          title: `Enter set quantity for ${row.colorOpt.color}`,
          description: "Number of sets must be at least 1.",
          variant: "error",
        });
        return;
      }
      if (row.requestedSets > row.remainingSets) {
        toast({
          title: `Insufficient stock for ${row.colorOpt.color}`,
          description: `Only ${row.remainingSets} complete set(s) available for ${row.colorOpt.color} after accounting for items already on this bill.`,
          variant: "error",
        });
        return;
      }
      validRows.push({
        color: row.colorOpt.color,
        sizeSet: row.matchedSet,
        setCount: row.requestedSets,
        lineGrossPaise: row.lineGrossPaise,
      });
    }

    if (validRows.length === 0) return;

    const totalPickedGross = validRows.reduce(
      (sum, r) => sum + r.lineGrossPaise,
      0
    );
    const discVal = Math.max(0, Number(setDiscountValue || 0));
    if (
      setDiscountType === "FIXED" &&
      rupeesToPaise(discVal) > totalPickedGross
    ) {
      toast({
        title: "Invalid discount",
        description: "Set discount cannot exceed line gross value.",
        variant: "error",
      });
      return;
    }
    if (setDiscountType === "PERCENT" && discVal > 100) {
      toast({
        title: "Invalid discount",
        description: "Percentage discount cannot exceed 100%.",
        variant: "error",
      });
      return;
    }

    const fixedTotalPaise =
      setDiscountType === "FIXED" ? rupeesToPaise(discVal) : 0;
    let remainingFixedPaise = fixedTotalPaise;

    const newLines: DraftSetLine[] = validRows.map((entry, idx) => {
      let lineDiscType: BillingDiscountType = setDiscountType;
      let lineDiscVal = setDiscountType === "PERCENT" ? discVal : 0;

      if (setDiscountType === "FIXED" && totalPickedGross > 0) {
        const sharePaise =
          idx === validRows.length - 1
            ? Math.min(entry.lineGrossPaise, remainingFixedPaise)
            : Math.min(
                entry.lineGrossPaise,
                Math.floor(
                  (fixedTotalPaise * entry.lineGrossPaise) / totalPickedGross
                )
              );
        remainingFixedPaise -= sharePaise;
        lineDiscVal = paiseToRupees(sharePaise);
        if (sharePaise === 0) lineDiscType = "NONE";
      }

      return {
        uid: `set-${entry.color}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        sizeSetId: entry.sizeSet._id,
        setCode: entry.sizeSet.setCode,
        setName: entry.sizeSet.setName,
        productStyleId: activeProduct._id,
        styleCode: activeProduct.styleCode,
        productName: activeProduct.name,
        color: entry.color,
        setCount: entry.setCount,
        setRatePaise: entry.sizeSet.finalSetPricePaise,
        gstRate: effectiveSetGst,
        discountType: lineDiscType,
        discountValue: lineDiscType === "NONE" ? 0 : lineDiscVal,
        variantBreakdown: entry.sizeSet.items.map((it) => ({
          productVariantId: it.productVariantId,
          sku: it.sku,
          size: it.size,
          qtyPerSet: it.qty,
          ratePerPiecePaise: it.ratePerPiecePaise,
          costPerPiecePaise: 0,
        })),
      };
    });

    const nextSetCart = [...setCart, ...newLines];
    setSetCart(nextSetCart);
    setSetCountInput("1");
    setSetCountsByColor({});
    setSetDiscountType("NONE");
    setSetDiscountValue("0");
    syncPaymentAmountIfNeeded(nextSetCart, looseCart);

    if (newLines.length === 1) {
      const only = newLines[0];
      toast({
        title: "Size set added",
        description: `${activeProduct.name} (${only.color}) × ${only.setCount} ${only.setName}`,
        variant: "success",
      });
    } else {
      const totalSetsAdded = newLines.reduce((s, l) => s + l.setCount, 0);
      toast({
        title: `${newLines.length} colour sets added`,
        description: `${activeProduct.name} (${newLines.map((l) => l.color).join(", ")}) — ${totalSetsAdded} set(s)`,
        variant: "success",
      });
    }
  }

  function handleAddLooseSizes() {
    if (!activeProduct || !activeColorOption) return;

    const picked: Array<{
      variant: (typeof activeColorOption.variants)[number];
      qty: number;
    }> = [];

    for (const variant of activeColorOption.variants) {
      const qty = Math.trunc(Number(looseQtyInputs[variant._id] || 0));
      if (qty <= 0) continue;
      const remaining = Math.max(
        0,
        variant.currentStock - (queuedQtyByVariantId[variant._id] ?? 0)
      );
      if (qty > remaining) {
        toast({
          title: "Insufficient stock",
          description: `${variant.sku} (${variant.size}) has only ${remaining} piece(s) left available.`,
          variant: "error",
        });
        return;
      }
      picked.push({ variant, qty });
    }

    if (picked.length === 0) {
      toast({
        title: "No quantities entered",
        description: "Enter quantity (1 or more) for at least one shirt size.",
        variant: "error",
      });
      return;
    }

    const totalPickedGross = picked.reduce(
      (sum, p) => sum + p.variant.wholesaleRatePaise * p.qty,
      0
    );
    const discVal = Math.max(0, Number(looseDiscountValue || 0));
    if (
      looseDiscountType === "FIXED" &&
      rupeesToPaise(discVal) > totalPickedGross
    ) {
      toast({
        title: "Invalid discount",
        description: "Discount cannot exceed selected loose items gross value.",
        variant: "error",
      });
      return;
    }
    if (looseDiscountType === "PERCENT" && discVal > 100) {
      toast({
        title: "Invalid discount",
        description: "Percentage discount cannot exceed 100%.",
        variant: "error",
      });
      return;
    }

    // If FIXED discount on multi-size loose selection, split proportionally in ₹ cleanly
    const fixedTotalPaise =
      looseDiscountType === "FIXED" ? rupeesToPaise(discVal) : 0;
    let remainingFixedPaise = fixedTotalPaise;

    const additions: DraftLooseLine[] = picked.map((item, idx) => {
      const lineGross = item.variant.wholesaleRatePaise * item.qty;
      let lineDiscType: BillingDiscountType = looseDiscountType;
      let lineDiscVal = looseDiscountType === "PERCENT" ? discVal : 0;

      if (looseDiscountType === "FIXED" && totalPickedGross > 0) {
        const sharePaise =
          idx === picked.length - 1
            ? Math.min(lineGross, remainingFixedPaise)
            : Math.min(
                lineGross,
                Math.floor((fixedTotalPaise * lineGross) / totalPickedGross)
              );
        remainingFixedPaise -= sharePaise;
        lineDiscVal = paiseToRupees(sharePaise);
        if (sharePaise === 0) lineDiscType = "NONE";
      }

      return {
        uid: `loose-${item.variant._id}-${Date.now()}-${idx}`,
        productVariantId: item.variant._id,
        productStyleId: activeProduct._id,
        sku: item.variant.sku,
        styleCode: activeProduct.styleCode,
        productName: activeProduct.name,
        color: activeColorOption.color,
        size: item.variant.size,
        quantity: item.qty,
        ratePerPiecePaise: item.variant.wholesaleRatePaise,
        costPerPiecePaise: 0,
        gstRate: effectiveLooseGst,
        discountType: lineDiscType,
        discountValue: lineDiscVal,
      };
    });

    const nextLooseCart = [...looseCart, ...additions];
    setLooseCart(nextLooseCart);
    setLooseQtyInputs({});
    setLooseDiscountType("NONE");
    setLooseDiscountValue("0");
    syncPaymentAmountIfNeeded(setCart, nextLooseCart);

    const totalPiecesAdded = picked.reduce((s, p) => s + p.qty, 0);
    toast({
      title: "Loose shirts added",
      description: `Added ${totalPiecesAdded} pcs across ${picked.length} size(s) of ${activeProduct.name} (${activeColorOption.color}).`,
      variant: "success",
    });
  }

  function handleRemoveSetLine(uid: string) {
    const next = setCart.filter((l) => l.uid !== uid);
    setSetCart(next);
    syncPaymentAmountIfNeeded(next, looseCart);
  }

  function getMaxSetsForCartLine(target: DraftSetLine): number {
    if (target.variantBreakdown.length === 0) return Number.POSITIVE_INFINITY;
    let maxAllowed = Number.POSITIVE_INFINITY;
    for (const vb of target.variantBreakdown) {
      const liveStock = variantStockById[vb.productVariantId] ?? 0;
      const otherQueued =
        (queuedQtyByVariantId[vb.productVariantId] ?? 0) -
        vb.qtyPerSet * target.setCount;
      const availForThisLine = Math.max(0, liveStock - otherQueued);
      const possible = Math.floor(
        availForThisLine / Math.max(1, vb.qtyPerSet)
      );
      if (possible < maxAllowed) maxAllowed = possible;
    }
    return maxAllowed;
  }

  function handleUpdateSetLineCount(uid: string, nextSetCount: number) {
    const target = setCart.find((l) => l.uid === uid);
    if (!target) return;
    const cleanNext = Math.trunc(nextSetCount);
    if (cleanNext < 1) return;

    const maxAllowed = getMaxSetsForCartLine(target);
    if (
      cleanNext > target.setCount &&
      Number.isFinite(maxAllowed) &&
      cleanNext > maxAllowed
    ) {
      toast({
        title: `Insufficient stock for ${target.color}`,
        description: `Maximum ${maxAllowed} complete set(s) available for ${target.color} (${target.setName}).`,
        variant: "error",
      });
      return;
    }

    const next = setCart.map((l) => {
      if (l.uid !== uid) return l;
      const newGrossPaise = l.setRatePaise * cleanNext;
      const nextDiscountValue =
        l.discountType === "FIXED"
          ? scaleFixedDiscountRupees({
              oldDiscountRupees: l.discountValue,
              oldQty: l.setCount,
              nextQty: cleanNext,
              newGrossPaise,
            })
          : l.discountValue;
      return { ...l, setCount: cleanNext, discountValue: nextDiscountValue };
    });
    setSetCart(next);
    syncPaymentAmountIfNeeded(next, looseCart);
  }

  function getMaxQtyForLooseLine(target: DraftLooseLine): number {
    const liveStock = variantStockById[target.productVariantId] ?? 0;
    const otherQueued =
      (queuedQtyByVariantId[target.productVariantId] ?? 0) - target.quantity;
    return Math.max(0, liveStock - otherQueued);
  }

  function handleUpdateLooseLineQty(uid: string, nextQty: number) {
    const target = looseCart.find((l) => l.uid === uid);
    if (!target) return;
    const cleanNext = Math.trunc(nextQty);
    if (cleanNext < 1) return;

    const maxAllowed = getMaxQtyForLooseLine(target);
    if (cleanNext > target.quantity && cleanNext > maxAllowed) {
      toast({
        title: "Insufficient stock",
        description: `${target.sku} (${target.size}) has maximum ${maxAllowed} piece(s) available.`,
        variant: "error",
      });
      return;
    }

    const next = looseCart.map((l) => {
      if (l.uid !== uid) return l;
      const newGrossPaise = l.ratePerPiecePaise * cleanNext;
      const nextDiscountValue =
        l.discountType === "FIXED"
          ? scaleFixedDiscountRupees({
              oldDiscountRupees: l.discountValue,
              oldQty: l.quantity,
              nextQty: cleanNext,
              newGrossPaise,
            })
          : l.discountValue;
      return { ...l, quantity: cleanNext, discountValue: nextDiscountValue };
    });
    setLooseCart(next);
    syncPaymentAmountIfNeeded(setCart, next);
  }

  function handleRemoveLooseLine(uid: string) {
    const next = looseCart.filter((l) => l.uid !== uid);
    setLooseCart(next);
    syncPaymentAmountIfNeeded(setCart, next);
  }

  function handlePaymentModeChange(nextMode: PaymentModeInput) {
    setPaymentMode(nextMode);
    if (nextMode === "CREDIT") {
      setAmountReceivedInput("0");
    } else if (grandTotalPaise > 0) {
      setAmountReceivedInput(String(paiseToRupees(grandTotalPaise)));
    }
  }

  async function refreshBootstrapAndHistory(preferCustomerId?: string) {
    const [bootRes, invRes, retRes] = await Promise.all([
      fetch(
        `/api/billing/bootstrap${preferCustomerId ? `?customerId=${preferCustomerId}` : ""}`,
        { cache: "no-store" }
      ),
      fetch(`/api/billing/invoices?limit=50`, { cache: "no-store" }),
      fetch(`/api/sales-returns?limit=50`, { cache: "no-store" }),
    ]);
    if (bootRes.ok) {
      const bootData = (await bootRes.json()) as BillingBootstrapDTO;
      setBootstrap(bootData);
      if (preferCustomerId) {
        const match = bootData.customers.find((c) => c._id === preferCustomerId);
        if (match) handleSelectCustomer(match);
      }
    }
    if (invRes.ok) {
      const invData = await invRes.json();
      setInvoices(invData.invoices ?? []);
      if (invData.summary) setInvoiceSummary(invData.summary);
    }
    if (retRes.ok) {
      const retData = await retRes.json();
      setSalesReturns(retData.returns ?? []);
      if (retData.summary) setReturnSummary(retData.summary);
    }
  }

  function openReturnModal(opts?: {
    customerId?: string;
    customerName?: string;
    salesInvoiceId?: string;
    invoiceNumber?: string;
  }) {
    setReturnPrefill(opts ?? {});
    setReturnOpen(true);
  }

  async function handleSaveInvoice() {
    if (saving) return;
    if (customerMode === "existing" && !selectedCustomer) {
      toast({
        title: "Select a customer",
        description: "Choose a customer or switch to New Customer to enter details.",
        variant: "error",
      });
      return;
    }
    if (customerMode === "new") {
      if (billCustomerName.trim().length < 2) {
        toast({
          title: "Customer Name / Firm required",
          description: "Enter at least 2 characters for Name / Firm.",
          variant: "error",
        });
        return;
      }
      if (billCustomerPhone.replace(/\D/g, "").length < 6) {
        toast({
          title: "Valid Mobile number required",
          description: "Enter the customer's mobile number.",
          variant: "error",
        });
        return;
      }
    }
    const cleanBillGstin = billCustomerGstin.trim().toUpperCase();
    if (
      cleanBillGstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
        cleanBillGstin
      )
    ) {
      toast({
        title: "Invalid Customer GSTIN",
        description:
          "Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5) or leave blank.",
        variant: "error",
      });
      return;
    }
    if (setCart.length === 0 && looseCart.length === 0) {
      toast({
        title: "Bill has no items",
        description: "Add at least one complete size set or loose size item.",
        variant: "error",
      });
      return;
    }
    if (!billCalculation) {
      toast({
        title: "Check discounts & bill lines",
        description: "One or more bill discount values are invalid.",
        variant: "error",
      });
      return;
    }
    if (paymentMode !== "CREDIT" && amountReceivedPaise <= 0) {
      toast({
        title: "Enter amount received",
        description:
          "Enter the amount received (> ₹0) or switch Payment Mode to Credit.",
        variant: "error",
      });
      return;
    }
    if (amountReceivedPaise > billCalculation.grandTotalPaise) {
      toast({
        title: "Amount exceeds bill total",
        description:
          "Amount received cannot exceed the final payable invoice amount.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      let targetCustomerId = selectedCustomer?._id ?? "";

      if (customerMode === "new") {
        const custRes = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shopName: billCustomerName.trim(),
            phone: billCustomerPhone.trim(),
            address: billCustomerAddress.trim(),
            village: billPlace.trim(),
            city: billPlace.trim(),
            gstin: cleanBillGstin,
            stateCode:
              /^\d{2}/.test(cleanBillGstin)
                ? cleanBillGstin.slice(0, 2)
                : bootstrap.shopSettings.stateCode || "27",
          }),
        });
        const custParsed = await safeReadJson<{
          customer?: CustomerDTO;
          error?: string;
        }>(custRes);
        const custData = custParsed.data;
        if (!custRes.ok || !custData?.customer?._id) {
          toast({
            title: "Could not save customer",
            description:
              custData?.error ||
              custParsed.parseError ||
              "Check customer details and try again.",
            variant: "error",
          });
          return;
        }
        const createdCustomer = custData.customer;
        const createdOption: BillingCustomerOptionDTO = {
          _id: createdCustomer._id,
          customerCode: createdCustomer.customerCode,
          shopName: createdCustomer.shopName,
          ownerName: createdCustomer.ownerName,
          phone: createdCustomer.phone,
          village: createdCustomer.village,
          city: createdCustomer.city,
          district: createdCustomer.district,
          address: createdCustomer.address,
          state: createdCustomer.state,
          stateCode: createdCustomer.stateCode,
          gstin: createdCustomer.gstin,
          creditLimitPaise: createdCustomer.creditLimitPaise,
          paymentTermsDays: createdCustomer.paymentTermsDays,
          outstandingBalancePaise: createdCustomer.outstandingBalancePaise,
        };
        setBootstrap((prev) => ({
          ...prev,
          customers: prev.customers.some((c) => c._id === createdOption._id)
            ? prev.customers
            : [createdOption, ...prev.customers],
        }));
        setCustomerMode("existing");
        setSelectedCustomerId(createdCustomer._id);
        targetCustomerId = createdCustomer._id;
      }

      const res = await fetch("/api/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: targetCustomerId,
          invoiceDate,
          dueDate,
          place: billPlace.trim(),
          customerName: billCustomerName.trim() || undefined,
          customerAddress: billCustomerAddress.trim(),
          customerPhone: billCustomerPhone.trim() || undefined,
          customerGstin: cleanBillGstin,
          isInterState,
          sizeSetLines: setCart.map((s) => ({
            sizeSetId: s.sizeSetId,
            color: s.color,
            setCount: s.setCount,
            gstRate: bootstrap.shopSettings.gstEnabled ? s.gstRate : 0,
            discountType: s.discountType,
            discountValue: s.discountValue,
          })),
          looseLines: looseCart.map((l) => ({
            productVariantId: l.productVariantId,
            quantity: l.quantity,
            gstRate: bootstrap.shopSettings.gstEnabled ? l.gstRate : 0,
            discountType: l.discountType,
            discountValue: l.discountValue,
          })),
          billDiscountType,
          billDiscountValue:
            billDiscountType === "NONE" ? 0 : Number(billDiscountValue || 0),
          paymentMode,
          amountReceived:
            paymentMode === "CREDIT" ? 0 : Number(amountReceivedInput || 0),
          referenceNo,
          notes,
          receivedBy: receivedBy.trim(),
          idempotencyKey,
        }),
      });

      const invParsed = await safeReadJson<{
        invoice?: SalesInvoiceDTO;
        error?: string;
      }>(res);
      const data = invParsed.data;
      if (!res.ok || !data?.invoice) {
        toast({
          title: "Could not save invoice",
          description:
            data?.error ||
            invParsed.parseError ||
            "Please review stock and billing details.",
          variant: "error",
        });
        return;
      }

      // Only mark saved after MongoDB transaction succeeded!
      setConfirmedInvoice(data.invoice);
      toast({
        title: `Invoice ${data.invoice.invoiceNumber} created`,
        description: `Saved ${data.invoice.totalPieces} shirt pcs for ${data.invoice.customerName}.`,
        variant: "success",
      });
      await refreshBootstrapAndHistory(targetCustomerId);
    } catch {
      toast({
        title: "Could not save the invoice",
        description:
          "Could not save the invoice. Check your connection and try again.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  function handleStartNewInvoice() {
    setConfirmedInvoice(null);
    setSetCart([]);
    setLooseCart([]);
    setBillDiscountType("NONE");
    setBillDiscountValue("0");
    setPaymentMode("CASH");
    setAmountReceivedInput("");
    setReferenceNo("");
    setNotes("");
    setReceivedBy("");
    setInvoiceDate(toISODateInput());
    setDueDate(
      addDaysISO(
        toISODateInput(),
        selectedCustomer?.paymentTermsDays ??
          bootstrap.shopSettings.defaultCreditDays
      )
    );
    setIdempotencyKey(makeIdempotencyKey());
  }

  async function handleFilterHistory(
    nextSearch = histSearch,
    nextStatus = histPaymentStatus,
    nextMode = histPaymentMode
  ) {
    setHistLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextSearch.trim()) qs.set("search", nextSearch.trim());
      if (nextStatus !== "ALL") qs.set("paymentStatus", nextStatus);
      if (nextMode !== "ALL") qs.set("paymentMode", nextMode);
      qs.set("limit", "60");
      const res = await fetch(`/api/billing/invoices?${qs.toString()}`, {
        cache: "no-store",
      });
      const parsed = await safeReadJson<{
        invoices?: SalesInvoiceDTO[];
        summary?: typeof invoiceSummary;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        toast({
          title: "Could not load invoice history",
          description:
            parsed.data?.error ||
            parsed.parseError ||
            "Check your connection and try again.",
          variant: "error",
        });
        return;
      }
      setInvoices(parsed.data.invoices ?? []);
      if (parsed.data.summary) setInvoiceSummary(parsed.data.summary);
    } catch {
      toast({
        title: "Could not load invoice history",
        description: "Check your connection and try again.",
        variant: "error",
      });
    } finally {
      setHistLoading(false);
    }
  }

  function handleCustomerCreated(created: CustomerDTO) {
    const newOption: BillingCustomerOptionDTO = {
      _id: created._id,
      customerCode: created.customerCode,
      shopName: created.shopName,
      ownerName: created.ownerName,
      phone: created.phone,
      village: created.village,
      city: created.city,
      district: created.district,
      address: created.address,
      state: created.state,
      stateCode: created.stateCode,
      gstin: created.gstin,
      creditLimitPaise: created.creditLimitPaise,
      paymentTermsDays: created.paymentTermsDays,
      outstandingBalancePaise: created.outstandingBalancePaise,
    };
    setBootstrap((prev) => ({
      ...prev,
      customers: [newOption, ...prev.customers].sort((a, b) =>
        a.shopName.localeCompare(b.shopName)
      ),
    }));
    handleSelectCustomer(newOption);
    setCustomerSearch("");
  }

  // If invoice just saved, show confirmation + printable GST invoice immediately
  if (confirmedInvoice) {
    return (
      <InvoicePrintView
        invoice={confirmedInvoice}
        shopSettings={bootstrap.shopSettings}
        isConfirmation
        canReturn={canCreateBill}
        canRestore={canRestoreBill}
        onNewInvoice={handleStartNewInvoice}
        onReturnRecorded={() => void refreshBootstrapAndHistory()}
        onRestored={(updated) => {
          setConfirmedInvoice(updated);
          void refreshBootstrapAndHistory();
        }}
      />
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="min-w-0 space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-[#E4ECF2] bg-white p-1 sm:inline-flex sm:w-auto">
            {canCreateBill && (
              <TabsTrigger value="pos" className="min-h-10 gap-1.5 text-xs sm:text-sm">
                <FilePlus2 className="h-4 w-4 shrink-0" />
                <span>New Wholesale Bill</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="history" className="min-h-10 gap-1.5 text-xs sm:text-sm">
              <Receipt className="h-4 w-4 shrink-0" />
              <span>Invoice History</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {invoices.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="returns" className="min-h-10 gap-1.5 text-xs sm:text-sm">
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span>Product Returns</span>
              <Badge variant="secondary" className="ml-0.5 text-[11px]">
                {salesReturns.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {activeTab === "pos" ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline" className="font-mono text-xs">
                Next Ref: {bootstrap.nextInvoicePreviewNumber}
              </Badge>
              <Badge
                variant={
                  bootstrap.shopSettings.gstEnabled ? "default" : "secondary"
                }
                className="text-xs"
              >
                {bootstrap.shopSettings.gstEnabled
                  ? `GST ${bootstrap.shopSettings.taxMode === "INCLUSIVE" ? "Inclusive" : "Exclusive"} • ${isInterState ? "IGST" : "CGST + SGST"}`
                  : "GST Disabled"}
              </Badge>
              {canCreateBill && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openReturnModal()}
                  className="h-8 bg-white text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Return Product
                </Button>
              )}
            </div>
          ) : (
            canCreateBill && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openReturnModal()}
                className="h-9 bg-white text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Return Product
              </Button>
            )
          )}
        </div>

        {/* ============================================================ */}
        {/* TAB 1: WHOLESALE BILLING POS                                  */}
        {/* ============================================================ */}
        {canCreateBill && (
          <TabsContent value="pos" className="min-w-0 space-y-4">
            {/* Step 1: Billing Header & Customer Selection */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <SectionCard
                className="min-w-0 lg:col-span-5"
                title="1. Bill & Customer Details"
                description="Enter customer details (Name / Firm, Address, GSTIN, Mobile) and bill place."
                action={
                  canManageCustomers ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={customerMode === "new" ? "default" : "outline"}
                        onClick={() =>
                          handleSwitchCustomerMode(
                            customerMode === "new" ? "existing" : "new"
                          )
                        }
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {customerMode === "new"
                          ? "Use Existing"
                          : "New Customer"}
                      </Button>
                    </div>
                  ) : null
                }
              >
                <div className="space-y-3.5">
                  {/* Bill Details: Bill No., Date, Place */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Bill No. (Auto)</Label>
                      <Input
                        readOnly
                        value={bootstrap.nextInvoicePreviewNumber}
                        className="bg-[#F7FAFC] font-mono text-xs text-[#1B679D]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pos-inv-date" className="text-xs">
                        Date *
                      </Label>
                      <Input
                        id="pos-inv-date"
                        type="date"
                        value={invoiceDate}
                        onChange={(e) => {
                          setInvoiceDate(e.target.value);
                          setDueDate(
                            addDaysISO(
                              e.target.value,
                              selectedCustomer?.paymentTermsDays ??
                                bootstrap.shopSettings.defaultCreditDays
                            )
                          );
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pos-bill-place" className="text-xs">
                        Place
                      </Label>
                      <Input
                        id="pos-bill-place"
                        value={billPlace}
                        onChange={(e) => setBillPlace(e.target.value)}
                        placeholder="e.g. Tasgaon"
                      />
                    </div>
                  </div>

                  {/* Customer Search & Picker (Existing Customer Mode) */}
                  {customerMode === "existing" && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="pos-cust-search" className="text-xs">
                          Select Saved Customer (Shop, Mobile or Village) *
                        </Label>
                        {canManageCustomers && (
                          <button
                            type="button"
                            onClick={() => setAddCustomerOpen(true)}
                            className="text-[11px] font-semibold text-[#1B679D] hover:underline"
                          >
                            + Full Customer Form
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                        <Input
                          id="pos-cust-search"
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          placeholder="e.g. Sai Collection or 9876543210..."
                          className="pl-9"
                        />
                      </div>

                      <NativeSelect
                        aria-label="Select retailer shop"
                        value={selectedCustomerId}
                        onChange={(e) => {
                          const chosen = bootstrap.customers.find(
                            (c) => c._id === e.target.value
                          );
                          if (chosen) handleSelectCustomer(chosen);
                          else {
                            setSelectedCustomerId("");
                            setBillCustomerName("");
                            setBillCustomerAddress("");
                            setBillCustomerGstin("");
                            setBillCustomerPhone("");
                          }
                        }}
                      >
                        <option value="">
                          -- Choose Customer ({bootstrap.customers.length}{" "}
                          active) --
                        </option>
                        {bootstrap.customers.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.shopName} • {c.phone}
                            {c.village ? ` (${c.village})` : ""} — Due{" "}
                            {formatPaiseINR(c.outstandingBalancePaise)}
                          </option>
                        ))}
                      </NativeSelect>

                      {customerSearch.trim().length > 0 && (
                        <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-2">
                          {filteredCustomers.length === 0 ? (
                            <p className="px-2 py-1.5 text-xs text-[#718096]">
                              No customer matching &ldquo;{customerSearch}&rdquo;.
                            </p>
                          ) : (
                            filteredCustomers.map((c) => (
                              <button
                                key={c._id}
                                type="button"
                                onClick={() => {
                                  handleSelectCustomer(c);
                                  setCustomerSearch("");
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                                  c._id === selectedCustomerId
                                    ? "border-[#2787C9] bg-[#EAF5FC]"
                                    : "border-[#E4ECF2] bg-white hover:bg-[#EAF5FC]/50"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#243447]">
                                    {c.shopName}
                                  </p>
                                  <p className="truncate text-[11px] text-[#718096]">
                                    {c.phone}
                                    {c.village ? ` • ${c.village}` : ""}
                                    {c.ownerName ? ` • ${c.ownerName}` : ""}
                                  </p>
                                </div>
                                <span className="shrink-0 font-semibold tabular-nums text-[#D99B32]">
                                  {formatPaiseINR(c.outstandingBalancePaise)}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Customer Details Form (Prints directly on Invoice PDF) */}
                  {(customerMode === "new" || selectedCustomer) && (
                    <div className="space-y-2.5 rounded-xl border border-[#BFE0F5] bg-[#EAF5FC]/45 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B679D]">
                          {customerMode === "new"
                            ? "New Customer Details (Auto-saved)"
                            : "Customer Details on Bill"}
                        </span>
                        {selectedCustomer && (
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className="bg-white font-mono text-[10px]"
                            >
                              {selectedCustomer.customerCode}
                            </Badge>
                            <span
                              className={`font-bold tabular-nums ${
                                selectedCustomer.outstandingBalancePaise > 0
                                  ? "text-[#D99B32]"
                                  : "text-[#229B70]"
                              }`}
                            >
                              Due:{" "}
                              {formatPaiseINR(
                                selectedCustomer.outstandingBalancePaise
                              )}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor="pos-cust-name" className="text-[11px]">
                            Name / Firm *
                          </Label>
                          <Input
                            id="pos-cust-name"
                            value={billCustomerName}
                            onChange={(e) => setBillCustomerName(e.target.value)}
                            placeholder="Customer or Firm Name"
                            className="h-9 bg-white text-xs"
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor="pos-cust-addr" className="text-[11px]">
                            Address
                          </Label>
                          <Input
                            id="pos-cust-addr"
                            value={billCustomerAddress}
                            onChange={(e) =>
                              setBillCustomerAddress(e.target.value)
                            }
                            placeholder="Shop / Market Road, Village, City"
                            className="h-9 bg-white text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="pos-cust-gstin" className="text-[11px]">
                            GSTIN
                          </Label>
                          <Input
                            id="pos-cust-gstin"
                            value={billCustomerGstin}
                            onChange={(e) => {
                              const clean = e.target.value
                                .toUpperCase()
                                .replace(/[^A-Z0-9]/g, "")
                                .slice(0, 15);
                              setBillCustomerGstin(clean);
                              if (/^\d{2}/.test(clean)) {
                                setIsInterState(
                                  clean.slice(0, 2) !==
                                    (bootstrap.shopSettings.stateCode || "27")
                                );
                              }
                            }}
                            placeholder="Optional 15-char GSTIN"
                            className="h-9 bg-white font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="pos-cust-phone" className="text-[11px]">
                            Mobile *
                          </Label>
                          <Input
                            id="pos-cust-phone"
                            type="tel"
                            value={billCustomerPhone}
                            onChange={(e) => setBillCustomerPhone(e.target.value)}
                            placeholder="10-digit Mobile No."
                            className="h-9 bg-white text-xs"
                          />
                        </div>

                        {duplicatePhoneCustomer && (
                          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F5D399] bg-[#FFF8EB] px-2.5 py-2 text-[11px] text-[#8A5300]">
                            <span>
                              A customer with this mobile already exists:{" "}
                              <strong>{duplicatePhoneCustomer.shopName}</strong>.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectCustomer(duplicatePhoneCustomer)
                              }
                              className="cursor-pointer font-semibold text-[#1B679D] underline hover:text-[#144F7A]"
                            >
                              Use existing?
                            </button>
                          </div>
                        )}
                      </div>

                      {bootstrap.shopSettings.gstEnabled && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#BFE0F5] pt-2">
                          <span className="text-[11px] text-[#556477]">
                            Tax Supply Type:
                          </span>
                          <NativeSelect
                            aria-label="GST supply type"
                            value={isInterState ? "INTER" : "INTRA"}
                            onChange={(e) =>
                              setIsInterState(e.target.value === "INTER")
                            }
                            className="h-8 w-auto bg-white text-xs"
                          >
                            <option value="INTRA">
                              Intra-State (CGST + SGST)
                            </option>
                            <option value="INTER">Inter-State (IGST)</option>
                          </NativeSelect>
                        </div>
                      )}
                    </div>
                  )}

                  {customerMode === "existing" && !selectedCustomer && (
                    <div className="rounded-xl border border-dashed border-[#CBD8E3] bg-[#F7FAFC] p-3 text-center text-xs text-[#718096]">
                      Select a saved customer above
                      {canManageCustomers
                        ? ' or click "New Customer" to enter Name / Firm, Address, GSTIN & Mobile.'
                        : "."}
                    </div>
                  )}
                </div>
              </SectionCard>

              {/* Step 2: Product & Size-Set / Loose Shirt Picker */}
              <SectionCard
                className="min-w-0 lg:col-span-7"
                title="2. Add Shirts (Complete Size Set or Loose Sizes)"
                description="Search by product name, style code, colour, or SKU."
              >
                <div className="space-y-4">
                  {/* Product Search + Selector */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="relative sm:col-span-6">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                      <Input
                        id="pos-prod-search"
                        value={productSearch}
                        onChange={(e) =>
                          handleProductSearchChange(e.target.value)
                        }
                        placeholder="Search Linen, LN001, Black, or SKU..."
                        className="pl-9"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <NativeSelect
                        aria-label="Select shirt product"
                        value={activeProduct?._id ?? ""}
                        onChange={(e) => handleSelectProduct(e.target.value)}
                      >
                        {filteredProducts.length === 0 ? (
                          <option value="">No matching products</option>
                        ) : (
                          filteredProducts.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.styleCode} — {p.name} ({p.totalStockPieces} pcs)
                            </option>
                          ))
                        )}
                      </NativeSelect>
                    </div>
                  </div>

                  {!activeProduct ? (
                    <EmptyState
                      icon={<Shirt className="h-6 w-6" />}
                      title="No active products available"
                      description="Add products and variants in the Product Catalog or adjust your search query."
                    />
                  ) : (
                    <>
                      {/* Colour Pills */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-[#243447]">
                              Available Colours for {activeProduct.name}
                            </span>
                            {saleMode === "SET" &&
                              activeProduct.colors.filter(
                                (c) => c.sizeSets.length > 0
                              ).length > 1 && (
                                <span className="text-[11px] font-medium text-[#1B679D]">
                                  (Select multiple colours)
                                </span>
                              )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {saleMode === "SET" &&
                              compatibleSetColorNames.length > 1 && (
                                <>
                                  {compatibleSetColorNames.some(
                                    (cn) =>
                                      !selectedSetColors.some(
                                        (sc) =>
                                          sc.toLowerCase() === cn.toLowerCase()
                                      )
                                  ) && (
                                    <button
                                      type="button"
                                      onClick={handleSelectAllSetColors}
                                      className="cursor-pointer rounded-md border border-[#BFE0F5] bg-[#EAF5FC] px-2 py-0.5 text-[11px] font-semibold text-[#1B679D] hover:bg-[#D7ECFA]"
                                    >
                                      Select All ({compatibleSetColorNames.length})
                                    </button>
                                  )}
                                  {selectedSetColors.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={handleResetSingleSetColor}
                                      className="cursor-pointer rounded-md border border-[#E4ECF2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#718096] hover:bg-[#F7FAFC]"
                                    >
                                      Reset (1)
                                    </button>
                                  )}
                                </>
                              )}
                            <span className="text-[11px] text-[#718096]">
                              HSN {activeProduct.hsnCode} •{" "}
                              {bootstrap.shopSettings.gstEnabled
                                ? `Default GST ${activeProduct.gstRate}%`
                                : "GST Disabled"}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {activeProduct.colors.map((c) => {
                            const isSelected =
                              saleMode === "SET"
                                ? selectedSetColors.some(
                                    (sc) =>
                                      sc.toLowerCase() ===
                                      c.color.toLowerCase()
                                  )
                                : c.color === activeColorOption?.color;
                            const totalSetsInColor = c.sizeSets.reduce(
                              (max, s) =>
                                Math.max(max, s.availableCompleteSets),
                              0
                            );
                            return (
                              <button
                                key={c.color}
                                type="button"
                                onClick={() => handleSelectColor(c.color)}
                                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                                  isSelected
                                    ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D] shadow-xs"
                                    : "border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC]"
                                }`}
                              >
                                {saleMode === "SET" && c.sizeSets.length > 0 && (
                                  <span
                                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                                      isSelected
                                        ? "border-[#2787C9] bg-[#2787C9] text-white"
                                        : "border-[#CBD8E3] bg-white text-transparent"
                                    }`}
                                  >
                                    <Check className="h-3 w-3" />
                                  </span>
                                )}
                                <span className="font-semibold">{c.color}</span>
                                <span className="text-[11px] text-[#718096]">
                                  {c.totalStockPieces} pcs
                                  {c.sizeSets.length > 0
                                    ? ` • ${totalSetsInColor} sets`
                                    : ""}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activeColorOption && (
                        <>
                          {/* Type 1 vs Type 2 Segmented Switcher */}
                          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSaleMode("SET");
                                const withSets = activeProduct.colors.filter(
                                  (c) => c.sizeSets.length > 0
                                );
                                if (
                                  selectedSetColors.length === 0 &&
                                  withSets.length > 0
                                ) {
                                  const preferred =
                                    withSets.find(
                                      (c) =>
                                        c.color === activeColorOption.color
                                    ) ?? withSets[0];
                                  setSelectedSetColors([preferred.color]);
                                  setSelectedColor(preferred.color);
                                }
                              }}
                              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                saleMode === "SET"
                                  ? "bg-[#2787C9] text-white shadow-xs"
                                  : "text-[#243447] hover:bg-white"
                              }`}
                            >
                              <Layers className="h-3.5 w-3.5 shrink-0" />
                              <span>Type 1: Complete Size Set</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSaleMode("LOOSE")}
                              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                saleMode === "LOOSE"
                                  ? "bg-[#2787C9] text-white shadow-xs"
                                  : "text-[#243447] hover:bg-white"
                              }`}
                            >
                              <Package className="h-3.5 w-3.5 shrink-0" />
                              <span>Type 2: Loose Size Sale</span>
                            </button>
                          </div>

                          {/* ========================================= */}
                          {/* TYPE 1: COMPLETE SIZE SET BUILDER         */}
                          {/* ========================================= */}
                          {saleMode === "SET" ? (
                            availableSetTemplates.length === 0 ? (
                              <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4 text-center text-xs text-[#718096]">
                                No active Size Sets configured for{" "}
                                <strong>
                                  {activeProduct.name} ({activeColorOption.color}
                                  )
                                </strong>
                                . Switch to{" "}
                                <button
                                  type="button"
                                  className="font-semibold text-[#1B679D] underline"
                                  onClick={() => setSaleMode("LOOSE")}
                                >
                                  Loose Size Sale
                                </button>{" "}
                                or create a Size Set first.
                              </div>
                            ) : activeSizeSet ? (
                              <div className="space-y-3.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC]/60 p-3.5">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                  <div className="space-y-1 sm:col-span-7">
                                    <Label
                                      htmlFor="pos-sizeset-select"
                                      className="text-xs"
                                    >
                                      Size Set *
                                    </Label>
                                    <NativeSelect
                                      id="pos-sizeset-select"
                                      value={activeSizeSet._id}
                                      onChange={(e) =>
                                        setSelectedSizeSetId(e.target.value)
                                      }
                                    >
                                      {availableSetTemplates.map((s) => (
                                        <option key={s._id} value={s._id}>
                                          {s.setName} (
                                          {s.items
                                            .map((i) => `${i.size}${i.qty}`)
                                            .join(" ")}{" "}
                                          • {s.totalShirtsPerSet} pcs/set) —{" "}
                                          {formatPaiseINR(s.finalSetPricePaise)}
                                        </option>
                                      ))}
                                    </NativeSelect>
                                  </div>

                                  <div className="space-y-1 sm:col-span-5">
                                    <Label
                                      htmlFor="pos-set-count"
                                      className="text-xs"
                                    >
                                      {selectedSetRows.length > 1
                                        ? `Sets per Colour (${selectedSetRows.length} selected)`
                                        : `Number of Sets (Avail: ${activeSetRemainingSets})`}
                                    </Label>
                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        aria-label="Decrease sets"
                                        disabled={parsedSetCount <= 1}
                                        onClick={() => {
                                          const nextVal = String(
                                            Math.max(1, parsedSetCount - 1)
                                          );
                                          setSetCountInput(nextVal);
                                        }}
                                      >
                                        <Minus className="h-3.5 w-3.5" />
                                      </Button>
                                      <Input
                                        id="pos-set-count"
                                        type="number"
                                        min={1}
                                        value={setCountInput}
                                        onChange={(e) => {
                                          setSetCountInput(e.target.value);
                                        }}
                                        className="text-center font-semibold tabular-nums"
                                      />
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        aria-label="Increase sets"
                                        disabled={
                                          parsedSetCount >=
                                          activeSetRemainingSets
                                        }
                                        onClick={() => {
                                          const nextVal = String(
                                            parsedSetCount + 1
                                          );
                                          setSetCountInput(nextVal);
                                        }}
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </div>
                                </div>

                                {/* Single-colour size breakdown OR multi-colour selected sets breakdown */}
                                {selectedSetRows.length <= 1 ? (
                                  <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-medium text-[#243447]">
                                        Size-wise Stock Deduction Preview:
                                      </span>
                                      <span className="font-semibold tabular-nums text-[#1B679D]">
                                        Total Shirts:{" "}
                                        {parsedSetCount *
                                          activeSizeSet.totalShirtsPerSet}{" "}
                                        pcs • Line Gross:{" "}
                                        {formatPaiseINR(
                                          activeSizeSet.finalSetPricePaise *
                                            parsedSetCount
                                        )}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                                      {activeSizeSet.items.map((item) => {
                                        const req = item.qty * parsedSetCount;
                                        const avail = Math.max(
                                          0,
                                          item.currentStock -
                                            (queuedQtyByVariantId[
                                              item.productVariantId
                                            ] ?? 0)
                                        );
                                        const short = req > avail;
                                        return (
                                          <div
                                            key={item.productVariantId}
                                            className={`rounded-lg border px-2 py-1.5 text-center text-[11px] tabular-nums ${
                                              short
                                                ? "border-[#F1B8B6] bg-[#FDEEEE] text-[#A93532]"
                                                : "border-[#E4ECF2] bg-white text-[#243447]"
                                            }`}
                                          >
                                            <p className="font-bold">
                                              {item.size}
                                            </p>
                                            <p>
                                              Req: <strong>{req}</strong>
                                            </p>
                                            <p className="text-[10px] opacity-80">
                                              Avail: {avail}
                                            </p>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-semibold text-[#243447]">
                                        Selected Colour Sets (
                                        {selectedSetRows.length} colours)
                                      </span>
                                      <span className="font-semibold tabular-nums text-[#1B679D]">
                                        {multiSetSummary.totalSets} set(s) •{" "}
                                        {multiSetSummary.totalPieces} pcs •
                                        Gross:{" "}
                                        {formatPaiseINR(
                                          multiSetSummary.totalGrossPaise
                                        )}
                                      </span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {selectedSetRows.map((row) => {
                                        const short =
                                          !row.matchedSet ||
                                          row.requestedSets < 1 ||
                                          row.requestedSets > row.remainingSets;
                                        return (
                                          <div
                                            key={row.colorOpt.color}
                                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                                              short
                                                ? "border-[#F1B8B6] bg-[#FDEEEE]"
                                                : "border-[#E4ECF2] bg-white"
                                            }`}
                                          >
                                            <div className="min-w-0 flex-1">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="font-semibold text-[#243447]">
                                                  {row.colorOpt.color}
                                                </span>
                                                <Badge
                                                  variant={
                                                    row.matchedSet &&
                                                    row.remainingSets > 0
                                                      ? "secondary"
                                                      : "outline"
                                                  }
                                                  className="text-[10px] tabular-nums"
                                                >
                                                  Avail: {row.remainingSets} sets
                                                </Badge>
                                              </div>
                                              <p className="text-[11px] text-[#718096]">
                                                {row.matchedSet
                                                  ? `${row.matchedSet.items.map((i) => `${i.size}×${i.qty}`).join(", ")} • ${formatPaiseINR(row.matchedSet.finalSetPricePaise)}/set`
                                                  : `Set "${activeSizeSet.setName}" unavailable for this colour`}
                                              </p>
                                            </div>

                                            <div className="flex items-center gap-2">
                                              <div className="flex items-center gap-1">
                                                <Button
                                                  type="button"
                                                  size="icon"
                                                  variant="outline"
                                                  className="h-8 w-8"
                                                  aria-label={`Decrease sets for ${row.colorOpt.color}`}
                                                  disabled={
                                                    !row.matchedSet ||
                                                    row.requestedSets <= 1
                                                  }
                                                  onClick={() =>
                                                    setSetCountsByColor(
                                                      (prev) => ({
                                                        ...prev,
                                                        [row.colorOpt.color]:
                                                          String(
                                                            Math.max(
                                                              1,
                                                              row.requestedSets -
                                                                1
                                                            )
                                                          ),
                                                      })
                                                    )
                                                  }
                                                >
                                                  <Minus className="h-3 w-3" />
                                                </Button>
                                                <Input
                                                  type="number"
                                                  min={1}
                                                  aria-label={`Set count for ${row.colorOpt.color}`}
                                                  value={row.rawCount}
                                                  onChange={(e) =>
                                                    setSetCountsByColor(
                                                      (prev) => ({
                                                        ...prev,
                                                        [row.colorOpt.color]:
                                                          e.target.value,
                                                      })
                                                    )
                                                  }
                                                  className="h-8 w-14 text-center text-xs font-semibold tabular-nums"
                                                />
                                                <Button
                                                  type="button"
                                                  size="icon"
                                                  variant="outline"
                                                  className="h-8 w-8"
                                                  aria-label={`Increase sets for ${row.colorOpt.color}`}
                                                  disabled={
                                                    !row.matchedSet ||
                                                    row.requestedSets >=
                                                      row.remainingSets
                                                  }
                                                  onClick={() =>
                                                    setSetCountsByColor(
                                                      (prev) => ({
                                                        ...prev,
                                                        [row.colorOpt.color]:
                                                          String(
                                                            row.requestedSets +
                                                              1
                                                          ),
                                                      })
                                                    )
                                                  }
                                                >
                                                  <Plus className="h-3 w-3" />
                                                </Button>
                                              </div>

                                              <span className="w-20 text-right font-semibold tabular-nums text-[#243447]">
                                                {formatPaiseINR(
                                                  row.lineGrossPaise
                                                )}
                                              </span>

                                              <button
                                                type="button"
                                                aria-label={`Deselect ${row.colorOpt.color}`}
                                                onClick={() =>
                                                  handleSelectColor(
                                                    row.colorOpt.color
                                                  )
                                                }
                                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                                              >
                                                <X className="h-3.5 w-3.5" />
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* Optional Discount + GST + Add CTA */}
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                                  <div className="space-y-1 sm:col-span-3">
                                    <Label className="text-[11px]">
                                      Line Discount
                                    </Label>
                                    <NativeSelect
                                      value={setDiscountType}
                                      onChange={(e) =>
                                        setSetDiscountType(
                                          e.target.value as BillingDiscountType
                                        )
                                      }
                                    >
                                      <option value="NONE">None</option>
                                      <option value="FIXED">Flat ₹</option>
                                      <option value="PERCENT">Percent %</option>
                                    </NativeSelect>
                                  </div>
                                  <div className="space-y-1 sm:col-span-3">
                                    <Label className="text-[11px]">
                                      Discount Value
                                    </Label>
                                    <Input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      disabled={setDiscountType === "NONE"}
                                      value={setDiscountValue}
                                      onChange={(e) =>
                                        setSetDiscountValue(e.target.value)
                                      }
                                    />
                                  </div>
                                  <div className="space-y-1 sm:col-span-3">
                                    <Label className="text-[11px]">
                                      GST Slab (%)
                                    </Label>
                                    <NativeSelect
                                      disabled={
                                        !bootstrap.shopSettings.gstEnabled
                                      }
                                      value={
                                        bootstrap.shopSettings.gstEnabled
                                          ? String(effectiveSetGst)
                                          : "0"
                                      }
                                      onChange={(e) =>
                                        setSetGstOverride(e.target.value)
                                      }
                                    >
                                      {buildTaxSelectOptions(
                                        bootstrap.shopSettings.taxCategories,
                                        effectiveSetGst
                                      ).map((opt) => (
                                        <option
                                          key={opt.code}
                                          value={String(opt.gstRate)}
                                        >
                                          {opt.label}
                                        </option>
                                      ))}
                                    </NativeSelect>
                                  </div>
                                  <div className="flex items-end sm:col-span-3">
                                    <Button
                                      type="button"
                                      onClick={handleAddSizeSet}
                                      disabled={
                                        selectedSetRows.length === 0 ||
                                        multiSetSummary.hasInvalid ||
                                        multiSetSummary.validColors === 0
                                      }
                                      className="w-full"
                                    >
                                      <Plus className="h-4 w-4" />
                                      {selectedSetRows.length > 1
                                        ? multiSetSummary.totalSets >
                                          selectedSetRows.length
                                          ? `Add ${multiSetSummary.totalSets} Sets (${selectedSetRows.length} Colours)`
                                          : `Add ${selectedSetRows.length} Colour Sets`
                                        : parsedSetCount > 1
                                          ? `Add ${parsedSetCount} Sets`
                                          : "Add Set"}
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            ) : null
                          ) : (
                            /* ========================================= */
                            /* TYPE 2: LOOSE SIZE SALE BUILDER           */
                            /* ========================================= */
                            <div className="space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC]/60 p-3.5">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {activeColorOption.variants.map((variant) => {
                                  const remaining = Math.max(
                                    0,
                                    variant.currentStock -
                                      (queuedQtyByVariantId[variant._id] ?? 0)
                                  );
                                  const val = Number(
                                    looseQtyInputs[variant._id] || 0
                                  );
                                  const over = val > remaining;
                                  return (
                                    <div
                                      key={variant._id}
                                      className={`rounded-lg border p-2.5 text-xs ${
                                        over
                                          ? "border-[#F1B8B6] bg-[#FDEEEE]"
                                          : "border-[#E4ECF2] bg-white"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div>
                                          <span className="text-sm font-bold text-[#243447]">
                                            Size {variant.size}
                                          </span>
                                          <p className="font-mono text-[10px] text-[#718096]">
                                            {variant.sku}
                                          </p>
                                        </div>
                                        <div className="text-right tabular-nums">
                                          <p className="font-semibold text-[#1B679D]">
                                            {formatPaiseINR(
                                              variant.wholesaleRatePaise
                                            )}
                                          </p>
                                          <p
                                            className={`text-[10px] ${
                                              remaining === 0
                                                ? "font-semibold text-[#D9534F]"
                                                : "text-[#718096]"
                                            }`}
                                          >
                                            Avail: {remaining} pcs
                                          </p>
                                        </div>
                                      </div>

                                      <div className="mt-2 flex items-center gap-1.5">
                                        <Button
                                          type="button"
                                          size="icon"
                                          variant="outline"
                                          className="h-9 w-9 shrink-0"
                                          aria-label={`Decrease ${variant.size}`}
                                          disabled={val <= 0}
                                          onClick={() =>
                                            setLooseQtyInputs((prev) => ({
                                              ...prev,
                                              [variant._id]: String(
                                                Math.max(0, val - 1)
                                              ),
                                            }))
                                          }
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </Button>
                                        <Input
                                          type="number"
                                          min={0}
                                          max={remaining}
                                          placeholder="0"
                                          aria-label={`Loose quantity for size ${variant.size}`}
                                          value={
                                            looseQtyInputs[variant._id] ?? ""
                                          }
                                          onChange={(e) =>
                                            setLooseQtyInputs((prev) => ({
                                              ...prev,
                                              [variant._id]: e.target.value,
                                            }))
                                          }
                                          className="h-9 text-center font-semibold tabular-nums"
                                        />
                                        <Button
                                          type="button"
                                          size="icon"
                                          variant="outline"
                                          className="h-9 w-9 shrink-0"
                                          aria-label={`Increase ${variant.size}`}
                                          disabled={val >= remaining}
                                          onClick={() =>
                                            setLooseQtyInputs((prev) => ({
                                              ...prev,
                                              [variant._id]: String(val + 1),
                                            }))
                                          }
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                                <div className="space-y-1 sm:col-span-3">
                                  <Label className="text-[11px]">
                                    Line Discount
                                  </Label>
                                  <NativeSelect
                                    value={looseDiscountType}
                                    onChange={(e) =>
                                      setLooseDiscountType(
                                        e.target.value as BillingDiscountType
                                      )
                                    }
                                  >
                                    <option value="NONE">None</option>
                                    <option value="FIXED">Flat ₹</option>
                                    <option value="PERCENT">Percent %</option>
                                  </NativeSelect>
                                </div>
                                <div className="space-y-1 sm:col-span-3">
                                  <Label className="text-[11px]">
                                    Discount Value
                                  </Label>
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    disabled={looseDiscountType === "NONE"}
                                    value={looseDiscountValue}
                                    onChange={(e) =>
                                      setLooseDiscountValue(e.target.value)
                                    }
                                  />
                                </div>
                                <div className="space-y-1 sm:col-span-3">
                                  <Label className="text-[11px]">
                                    GST Slab (%)
                                  </Label>
                                  <NativeSelect
                                    disabled={
                                      !bootstrap.shopSettings.gstEnabled
                                    }
                                    value={
                                      bootstrap.shopSettings.gstEnabled
                                        ? String(effectiveLooseGst)
                                        : "0"
                                    }
                                    onChange={(e) =>
                                      setLooseGstOverride(e.target.value)
                                    }
                                  >
                                    {buildTaxSelectOptions(
                                      bootstrap.shopSettings.taxCategories,
                                      effectiveLooseGst
                                    ).map((opt) => (
                                      <option
                                        key={opt.code}
                                        value={String(opt.gstRate)}
                                      >
                                        {opt.label}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </div>
                                <div className="flex items-end sm:col-span-3">
                                  <Button
                                    type="button"
                                    onClick={handleAddLooseSizes}
                                    className="w-full"
                                  >
                                    <Plus className="h-4 w-4" />
                                    Add Loose
                                  </Button>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </SectionCard>
            </div>

            {/* Step 3: Bill Items Table + Bill Summary & Payment Settlement */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <SectionCard
                className="min-w-0 lg:col-span-7"
                title="3. Bill Items"
                description="Size sets and loose sizes queued for this wholesale invoice."
              >
                {setCart.length === 0 && looseCart.length === 0 ? (
                  <EmptyState
                    icon={<ShoppingCart className="h-6 w-6" />}
                    title="No shirts added to this bill yet"
                    description="Use Section 2 above to add a Complete Size Set or Loose Sizes."
                  />
                ) : !billCalculation ? (
                  <div className="rounded-xl border border-[#F3C6C5] bg-[#FDF2F2] p-4 text-xs text-[#A93532]">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Unable to calculate bill totals
                    </p>
                    <p className="mt-1">
                      {billCalculationError ||
                        "Review bill or line discount values in Section 4."}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Mobile Cards (< md) */}
                    <div className="space-y-2.5 md:hidden">
                      {billCalculation.sizeSetLines.map((line, idx) => {
                        const draftLine = setCart[idx];
                        const draftUid = draftLine?.uid;
                        const maxSets = draftLine
                          ? getMaxSetsForCartLine(draftLine)
                          : Number.POSITIVE_INFINITY;
                        const taxPaise =
                          line.cgstPaise + line.sgstPaise + line.igstPaise;
                        return (
                          <div
                            key={draftUid || idx}
                            className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-[#243447]">
                                  {line.productName} ({line.styleCode})
                                </p>
                                <p className="text-[#718096]">
                                  {line.color} • Set: {line.setName} (
                                  {line.setCount} {line.setCount === 1 ? "set" : "sets"} / {line.totalPieces} pcs)
                                </p>
                                {draftUid && (
                                  <div className="mt-1.5 inline-flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      aria-label={`Decrease bill sets for ${line.color}`}
                                      disabled={line.setCount <= 1}
                                      onClick={() =>
                                        handleUpdateSetLineCount(
                                          draftUid,
                                          line.setCount - 1
                                        )
                                      }
                                      className="h-7 w-7"
                                    >
                                      <Minus className="h-3 w-3" />
                                    </Button>
                                    <span className="min-w-[2.25rem] text-center font-semibold tabular-nums text-[#243447]">
                                      {line.setCount} {line.setCount === 1 ? "set" : "sets"}
                                    </span>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      aria-label={`Increase bill sets for ${line.color}`}
                                      disabled={line.setCount >= maxSets}
                                      onClick={() =>
                                        handleUpdateSetLineCount(
                                          draftUid,
                                          line.setCount + 1
                                        )
                                      }
                                      className="h-7 w-7"
                                    >
                                      <Plus className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                aria-label="Remove item"
                                onClick={() =>
                                  draftUid && handleRemoveSetLine(draftUid)
                                }
                                className="h-9 w-9 shrink-0 text-[#D9534F]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-[#556477]">
                              {line.variantBreakdown
                                .map((vb) => `${vb.size}×${vb.totalQty}`)
                                .join(", ")}
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#E4ECF2] pt-2 tabular-nums">
                              <div>
                                <span className="block text-[10px] text-[#718096]">
                                  Rate
                                </span>
                                <span>{formatPaiseINR(line.setRatePaise)}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-[#718096]">
                                  Disc / Tax
                                </span>
                                <span>
                                  {formatPaiseINR(line.discountPaise)} /{" "}
                                  {formatPaiseINR(taxPaise)}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="block text-[10px] text-[#718096]">
                                  Total
                                </span>
                                <span className="font-bold text-[#243447]">
                                  {formatPaiseINR(line.lineTotalPaise)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {billCalculation.looseLines.map((line, idx) => {
                        const draftLine = looseCart[idx];
                        const draftUid = draftLine?.uid;
                        const maxLooseQty = draftLine
                          ? getMaxQtyForLooseLine(draftLine)
                          : Number.POSITIVE_INFINITY;
                        const taxPaise =
                          line.cgstPaise + line.sgstPaise + line.igstPaise;
                        return (
                          <div
                            key={draftUid || idx}
                            className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-[#243447]">
                                  {line.productName} ({line.styleCode})
                                </p>
                                <p className="text-[#718096]">
                                  {line.color} • Loose Size {line.size} (
                                  {line.quantity} pcs)
                                </p>
                                {draftUid && (
                                  <div className="mt-1.5 inline-flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      aria-label={`Decrease quantity for ${line.sku}`}
                                      disabled={line.quantity <= 1}
                                      onClick={() =>
                                        handleUpdateLooseLineQty(
                                          draftUid,
                                          line.quantity - 1
                                        )
                                      }
                                      className="h-7 w-7"
                                    >
                                      <Minus className="h-3 w-3" />
                                    </Button>
                                    <span className="min-w-[2.25rem] text-center font-semibold tabular-nums text-[#243447]">
                                      {line.quantity} pcs
                                    </span>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      aria-label={`Increase quantity for ${line.sku}`}
                                      disabled={line.quantity >= maxLooseQty}
                                      onClick={() =>
                                        handleUpdateLooseLineQty(
                                          draftUid,
                                          line.quantity + 1
                                        )
                                      }
                                      className="h-7 w-7"
                                    >
                                      <Plus className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                aria-label="Remove item"
                                onClick={() =>
                                  draftUid && handleRemoveLooseLine(draftUid)
                                }
                                className="h-9 w-9 shrink-0 text-[#D9534F]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#E4ECF2] pt-2 tabular-nums">
                              <div>
                                <span className="block text-[10px] text-[#718096]">
                                  Rate/Pc
                                </span>
                                <span>
                                  {formatPaiseINR(line.ratePerPiecePaise)}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] text-[#718096]">
                                  Disc / Tax
                                </span>
                                <span>
                                  {formatPaiseINR(line.discountPaise)} /{" "}
                                  {formatPaiseINR(taxPaise)}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="block text-[10px] text-[#718096]">
                                  Total
                                </span>
                                <span className="font-bold text-[#243447]">
                                  {formatPaiseINR(line.lineTotalPaise)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table (>= md) */}
                    <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                          <tr>
                            <th className="px-2.5 py-2 font-medium">
                              Product / Colour
                            </th>
                            <th className="px-2.5 py-2 font-medium">
                              Size Set / Sizes
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Sets
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Pcs
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Rate
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Disc
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Tax
                            </th>
                            <th className="px-2.5 py-2 text-right font-medium">
                              Line Total
                            </th>
                            <th className="px-2 py-2 text-right font-medium">
                              Del
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4ECF2]">
                          {billCalculation.sizeSetLines.map((line, idx) => {
                            const draftLine = setCart[idx];
                            const draftUid = draftLine?.uid;
                            const maxSets = draftLine
                              ? getMaxSetsForCartLine(draftLine)
                              : Number.POSITIVE_INFINITY;
                            const taxPaise =
                              line.cgstPaise + line.sgstPaise + line.igstPaise;
                            return (
                              <tr
                                key={draftUid || idx}
                                className="hover:bg-[#F7FAFC]/60"
                              >
                                <td className="px-2.5 py-2">
                                  <p className="font-semibold text-[#243447]">
                                    {line.productName}
                                  </p>
                                  <p className="text-[11px] text-[#718096]">
                                    {line.styleCode} • {line.color}
                                  </p>
                                </td>
                                <td className="px-2.5 py-2">
                                  <p className="font-medium text-[#243447]">
                                    {line.setName}
                                  </p>
                                  <p className="font-mono text-[10px] text-[#718096]">
                                    {line.variantBreakdown
                                      .map((vb) => `${vb.size}×${vb.totalQty}`)
                                      .join(", ")}
                                  </p>
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">
                                  {draftUid ? (
                                    <div className="inline-flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        aria-label={`Decrease bill sets for ${line.color}`}
                                        disabled={line.setCount <= 1}
                                        onClick={() =>
                                          handleUpdateSetLineCount(
                                            draftUid,
                                            line.setCount - 1
                                          )
                                        }
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC] disabled:opacity-40"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <span className="min-w-[1.5rem] text-center font-semibold tabular-nums text-[#243447]">
                                        {line.setCount}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={`Increase bill sets for ${line.color}`}
                                        disabled={line.setCount >= maxSets}
                                        onClick={() =>
                                          handleUpdateSetLineCount(
                                            draftUid,
                                            line.setCount + 1
                                          )
                                        }
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC] disabled:opacity-40"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    line.setCount
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums">
                                  {line.totalPieces}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">
                                  {formatPaiseINR(line.setRatePaise)}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#229B70]">
                                  {line.discountPaise > 0
                                    ? `-${formatPaiseINR(line.discountPaise)}`
                                    : "—"}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#718096]">
                                  {formatPaiseINR(taxPaise)} ({line.gstRate}%)
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums text-[#243447]">
                                  {formatPaiseINR(line.lineTotalPaise)}
                                </td>
                                <td className="px-2 py-2 text-right">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Remove set item"
                                    onClick={() =>
                                      draftUid && handleRemoveSetLine(draftUid)
                                    }
                                    className="h-8 w-8 text-[#D9534F] hover:bg-[#FDEEEE]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}

                          {billCalculation.looseLines.map((line, idx) => {
                            const draftLine = looseCart[idx];
                            const draftUid = draftLine?.uid;
                            const maxLooseQty = draftLine
                              ? getMaxQtyForLooseLine(draftLine)
                              : Number.POSITIVE_INFINITY;
                            const taxPaise =
                              line.cgstPaise + line.sgstPaise + line.igstPaise;
                            return (
                              <tr
                                key={draftUid || idx}
                                className="hover:bg-[#F7FAFC]/60"
                              >
                                <td className="px-2.5 py-2">
                                  <p className="font-semibold text-[#243447]">
                                    {line.productName}
                                  </p>
                                  <p className="text-[11px] text-[#718096]">
                                    {line.styleCode} • {line.color}
                                  </p>
                                </td>
                                <td className="px-2.5 py-2">
                                  <p className="font-medium text-[#243447]">
                                    Loose: Size {line.size}
                                  </p>
                                  <p className="font-mono text-[10px] text-[#718096]">
                                    {line.sku}
                                  </p>
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right text-[#718096]">
                                  —
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums">
                                  {draftUid ? (
                                    <div className="inline-flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        aria-label={`Decrease quantity for ${line.sku}`}
                                        disabled={line.quantity <= 1}
                                        onClick={() =>
                                          handleUpdateLooseLineQty(
                                            draftUid,
                                            line.quantity - 1
                                          )
                                        }
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC] disabled:opacity-40"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <span className="min-w-[1.5rem] text-center font-semibold tabular-nums text-[#243447]">
                                        {line.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={`Increase quantity for ${line.sku}`}
                                        disabled={line.quantity >= maxLooseQty}
                                        onClick={() =>
                                          handleUpdateLooseLineQty(
                                            draftUid,
                                            line.quantity + 1
                                          )
                                        }
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC] disabled:opacity-40"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    line.quantity
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">
                                  {formatPaiseINR(line.ratePerPiecePaise)}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#229B70]">
                                  {line.discountPaise > 0
                                    ? `-${formatPaiseINR(line.discountPaise)}`
                                    : "—"}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#718096]">
                                  {formatPaiseINR(taxPaise)} ({line.gstRate}%)
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums text-[#243447]">
                                  {formatPaiseINR(line.lineTotalPaise)}
                                </td>
                                <td className="px-2 py-2 text-right">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Remove loose item"
                                    onClick={() =>
                                      draftUid &&
                                      handleRemoveLooseLine(draftUid)
                                    }
                                    className="h-8 w-8 text-[#D9534F] hover:bg-[#FDEEEE]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </SectionCard>

              {/* Step 4: Summary & Payment */}
              <SectionCard
                className="min-w-0 lg:col-span-5"
                title="4. Summary & Payment"
                description="Review totals, settlement mode & save transactionally."
              >
                <div className="space-y-4">
                  {/* Overall Bill Discount */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-xs">Bill Discount</Label>
                        <NativeSelect
                          value={billDiscountType}
                          onChange={(e) => {
                            setBillDiscountType(
                              e.target.value as BillingDiscountType
                            );
                            if (e.target.value === "NONE") {
                              setBillDiscountValue("0");
                            }
                          }}
                        >
                          <option value="NONE">No Extra Discount</option>
                          <option value="FIXED">Flat Bill Discount (₹, per bill)</option>
                          <option value="PERCENT">Bill Discount (%)</option>
                        </NativeSelect>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Discount Value</Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={billDiscountType === "NONE"}
                          value={billDiscountValue}
                          onChange={(e) => setBillDiscountValue(e.target.value)}
                          aria-invalid={Boolean(billCalculationError)}
                        />
                      </div>
                    </div>
                    {billCalculationError && (
                      <p className="flex items-center gap-1.5 text-xs font-medium text-[#D9534F]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {billCalculationError}
                      </p>
                    )}
                  </div>

                  {/* Summary Breakdown */}
                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs tabular-nums">
                    <div className="space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#718096]">Total Sets</span>
                        <span className="font-semibold text-[#243447]">
                          {billCalculation?.totalSetCount ?? 0} set(s)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#718096]">
                          Total Shirt Pieces
                        </span>
                        <span className="font-semibold text-[#243447]">
                          {billCalculation?.totalPieces ?? 0} pcs
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-[#E4ECF2] pt-1.5">
                        <span className="text-[#718096]">Gross Amount</span>
                        <span className="font-medium text-[#243447]">
                          {formatPaiseINR(
                            billCalculation?.grossAmountPaise ?? 0
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#718096]">Discount</span>
                        <span className="font-medium text-[#229B70]">
                          -
                          {formatPaiseINR(billCalculation?.discountPaise ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#718096]">Taxable Value</span>
                        <span className="font-medium text-[#243447]">
                          {formatPaiseINR(
                            billCalculation?.subtotalTaxablePaise ?? 0
                          )}
                        </span>
                      </div>
                      {bootstrap.shopSettings.gstEnabled ? (
                        isInterState ? (
                          <div className="flex justify-between">
                            <span className="text-[#718096]">IGST</span>
                            <span className="font-medium text-[#243447]">
                              {formatPaiseINR(billCalculation?.igstPaise ?? 0)}
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="flex justify-between">
                              <span className="text-[#718096]">CGST</span>
                              <span className="font-medium text-[#243447]">
                                {formatPaiseINR(
                                  billCalculation?.cgstPaise ?? 0
                                )}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#718096]">SGST</span>
                              <span className="font-medium text-[#243447]">
                                {formatPaiseINR(
                                  billCalculation?.sgstPaise ?? 0
                                )}
                              </span>
                            </div>
                          </>
                        )
                      ) : (
                        <div className="flex justify-between">
                          <span className="text-[#718096]">GST</span>
                          <span className="text-[#718096]">Disabled</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-[#718096]">Total (before round-off)</span>
                        <span className="font-medium text-[#243447]">
                          {formatPaiseINR(
                            billCalculation?.exactTotalPaise ?? 0
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#718096]">Round-off</span>
                        <span className="text-[#718096]">
                          {(billCalculation?.roundOffPaise ?? 0) > 0 ? "+" : ""}
                          {formatPaiseINR(billCalculation?.roundOffPaise ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-[#CBD8E3] pt-2 text-base font-bold text-[#243447]">
                        <span>Grand Total (Payable)</span>
                        <span className="text-[#1B679D]">
                          {formatPaiseINR(grandTotalPaise)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Payment Settlement */}
                  <div className="space-y-3 border-t border-[#E4ECF2] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-semibold text-[#243447]">
                        Payment Settlement
                      </Label>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={grandTotalPaise <= 0}
                          onClick={() => {
                            if (paymentMode === "CREDIT") {
                              setPaymentMode("CASH");
                            }
                            setAmountReceivedInput(
                              String(paiseToRupees(grandTotalPaise))
                            );
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          Full Pay
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={grandTotalPaise <= 0}
                          onClick={() => {
                            if (paymentMode === "CREDIT") {
                              setPaymentMode("CASH");
                            }
                            const halfPaise = Math.round(grandTotalPaise / 2);
                            setAmountReceivedInput(
                              String(paiseToRupees(halfPaise))
                            );
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          50% Partial
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handlePaymentModeChange("CREDIT")}
                          className="h-7 px-2 text-[11px]"
                        >
                          Full Credit
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="pos-pay-mode" className="text-xs">
                          Payment Mode *
                        </Label>
                        <NativeSelect
                          id="pos-pay-mode"
                          value={paymentMode}
                          onChange={(e) =>
                            handlePaymentModeChange(
                              e.target.value as PaymentModeInput
                            )
                          }
                        >
                          <option value="CASH">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="BANK_TRANSFER">Bank Transfer</option>
                          <option value="CHEQUE">Cheque</option>
                          <option value="CREDIT">Credit (Pay Later)</option>
                        </NativeSelect>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="pos-amt-rec" className="text-xs">
                          Amount Received (₹)
                        </Label>
                        <Input
                          id="pos-amt-rec"
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={paymentMode === "CREDIT"}
                          value={
                            paymentMode === "CREDIT" ? "0" : amountReceivedInput
                          }
                          onChange={(e) =>
                            setAmountReceivedInput(e.target.value)
                          }
                          placeholder="0.00"
                          className="font-semibold tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="pos-ref-no" className="text-xs">
                          Reference Number
                        </Label>
                        <Input
                          id="pos-ref-no"
                          value={referenceNo}
                          onChange={(e) => setReferenceNo(e.target.value)}
                          placeholder="UPI / UTR / Cheque No."
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pos-due-date" className="text-xs">
                          Due Date
                        </Label>
                        <Input
                          id="pos-due-date"
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="pos-remarks" className="text-xs">
                          Remarks / Terms
                        </Label>
                        <Input
                          id="pos-remarks"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Transport LR #, bundle count, terms..."
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pos-received-by" className="text-xs">
                          Received By (Optional)
                        </Label>
                        <Input
                          id="pos-received-by"
                          value={receivedBy}
                          onChange={(e) => setReceivedBy(e.target.value)}
                          placeholder="Receiver name (leave blank for signature)"
                        />
                      </div>
                    </div>

                    {/* Live Balance Readout */}
                    <div className="flex items-center justify-between rounded-lg border border-[#E4ECF2] bg-white px-3 py-2.5 text-xs">
                      <span className="font-medium text-[#718096]">
                        Balance Due on Bill
                      </span>
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          balanceDuePaise > 0
                            ? "text-[#D99B32]"
                            : balanceDuePaise < 0
                              ? "text-[#D9534F]"
                              : "text-[#229B70]"
                        }`}
                      >
                        {formatPaiseINR(balanceDuePaise)}
                      </span>
                    </div>

                    {balanceDuePaise < 0 && (
                      <p className="flex items-center gap-1.5 text-xs text-[#D9534F]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Amount received cannot exceed the Grand Total (Payable).
                      </p>
                    )}

                    {!billCalculation &&
                      (setCart.length > 0 || looseCart.length > 0) &&
                      billCalculationError && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-[#D9534F]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {billCalculationError}
                        </p>
                      )}

                    <Button
                      type="button"
                      size="lg"
                      onClick={() => void handleSaveInvoice()}
                      disabled={
                        saving ||
                        (customerMode === "existing" && !selectedCustomer) ||
                        (customerMode === "new" &&
                          (billCustomerName.trim().length < 2 ||
                            billCustomerPhone.replace(/\D/g, "").length < 6)) ||
                        !billCalculation ||
                        balanceDuePaise < 0
                      }
                      className="w-full"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {saving
                        ? "Saving Transaction..."
                        : `Save & Issue Invoice (${formatPaiseINR(grandTotalPaise)})`}
                    </Button>
                  </div>
                </div>
              </SectionCard>
            </div>
          </TabsContent>
        )}

        {/* ============================================================ */}
        {/* TAB 2: WHOLESALE INVOICE HISTORY                              */}
        {/* ============================================================ */}
        <TabsContent value="history" className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              title="Issued Invoices"
              value={invoiceSummary.totalInvoices}
              subtitle={`${invoiceSummary.totalPieces.toLocaleString("en-IN")} shirt pcs billed`}
              icon={Receipt}
              tone="sky"
            />
            <StatCard
              title="Total Billed"
              value={formatPaiseINR(invoiceSummary.totalBilledPaise)}
              subtitle="Net wholesale sales"
              icon={ShoppingCart}
              tone="sky"
            />
            <StatCard
              title="Collected"
              value={formatPaiseINR(invoiceSummary.totalCollectedPaise)}
              subtitle="Cash / UPI / Bank / Cheque"
              icon={CheckCircle2}
              tone="success"
            />
            <StatCard
              title="Pending Credit Due"
              value={formatPaiseINR(invoiceSummary.totalPendingPaise)}
              subtitle="Receivable from retailers"
              icon={CreditCard}
              tone={
                invoiceSummary.totalPendingPaise > 0 ? "warning" : "success"
              }
            />
          </div>

          <SectionCard
            title="Wholesale Invoices"
            description="Open any invoice to print or save as PDF."
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                <div className="relative lg:col-span-5">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                  <Input
                    value={histSearch}
                    onChange={(e) => setHistSearch(e.target.value)}
                    placeholder="Search invoice #, shop name, or mobile..."
                    className="pl-9"
                  />
                </div>
                <div className="lg:col-span-3">
                  <NativeSelect
                    value={histPaymentStatus}
                    onChange={(e) => setHistPaymentStatus(e.target.value)}
                  >
                    <option value="ALL">All Payment Status</option>
                    <option value="PAID">Paid</option>
                    <option value="PARTIAL">Partial</option>
                    <option value="UNPAID">Unpaid (Credit)</option>
                  </NativeSelect>
                </div>
                <div className="lg:col-span-2">
                  <NativeSelect
                    value={histPaymentMode}
                    onChange={(e) => setHistPaymentMode(e.target.value)}
                  >
                    <option value="ALL">All Modes</option>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CREDIT">Credit</option>
                  </NativeSelect>
                </div>
                <div className="lg:col-span-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={histLoading}
                    onClick={() => void handleFilterHistory()}
                    className="h-10 w-full"
                  >
                    {histLoading ? "Loading..." : "Filter"}
                  </Button>
                </div>
              </div>

              {invoices.length === 0 ? (
                <EmptyState
                  icon={<Receipt className="h-6 w-6" />}
                  title="No matching invoices"
                  description="Create your first wholesale invoice in the New Wholesale Bill tab or clear active filters."
                />
              ) : (
                <>
                  {/* Mobile History Cards (< md) */}
                  <div className="space-y-2.5 md:hidden">
                    {invoices.map((inv) => (
                      <div
                        key={inv._id}
                        className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={`/billing/${inv._id}`}
                              className="font-mono text-sm font-bold text-[#1B679D] hover:underline"
                            >
                              {inv.invoiceNumber}
                            </Link>
                            <p className="font-semibold text-[#243447]">
                              {inv.customerName}
                            </p>
                            <p className="text-[11px] text-[#718096]">
                              {formatDate(inv.invoiceDate)} •{" "}
                              {inv.paymentMode.replaceAll("_", " ")} •{" "}
                              {inv.totalPieces} pcs
                            </p>
                          </div>
                          <StatusBadge
                            status={
                              inv.status === "CANCELLED"
                                ? "CANCELLED"
                                : inv.paymentStatus
                            }
                          />
                        </div>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-[#E4ECF2] bg-white p-2 tabular-nums">
                          <div>
                            <span className="block text-[10px] text-[#718096]">
                              Bill Total
                            </span>
                            <span className="font-bold text-[#243447]">
                              {formatPaiseINR(inv.grandTotalPaise)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#718096]">
                              Paid
                            </span>
                            <span className="font-semibold text-[#229B70]">
                              {formatPaiseINR(inv.paidAmountPaise)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[10px] text-[#718096]">
                              Balance
                            </span>
                            <span
                              className={`font-bold ${
                                inv.balanceDuePaise > 0
                                  ? "text-[#D99B32]"
                                  : "text-[#229B70]"
                              }`}
                            >
                              {formatPaiseINR(inv.balanceDuePaise)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <div className="col-span-2">
                            <SendWhatsAppButton
                              mode="invoice"
                              customerId={inv.customerId}
                              customerName={inv.customerName}
                              customerPhone={inv.customerPhone}
                              shopSettings={bootstrap.shopSettings}
                              source="INVOICE_HISTORY"
                              invoice={{
                                _id: inv._id,
                                invoiceNumber: inv.invoiceNumber,
                                invoiceDate: inv.invoiceDate,
                                grandTotalPaise: inv.grandTotalPaise,
                                balanceDuePaise: inv.balanceDuePaise,
                                status: inv.status,
                                publicToken: inv.publicToken,
                                publicTokenExpiresAt: inv.publicTokenExpiresAt,
                                publicTokenRevokedAt: inv.publicTokenRevokedAt,
                              }}
                              onLinkGenerated={(created) =>
                                setInvoices((prev) =>
                                  prev.map((row) =>
                                    row._id === inv._id
                                      ? {
                                          ...row,
                                          publicToken: created.publicToken,
                                          publicTokenExpiresAt:
                                            created.publicTokenExpiresAt,
                                          publicTokenRevokedAt: null,
                                        }
                                      : row
                                  )
                                )
                              }
                            />
                          </div>
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/print/invoices/${inv._id}`}>
                              <Printer className="h-3.5 w-3.5" />
                              Print View
                            </Link>
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/billing/${inv._id}`}>
                              Invoice Detail
                            </Link>
                          </Button>
                          {canCreateBill && inv.status === "ISSUED" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openReturnModal({
                                  customerId: inv.customerId,
                                  customerName: inv.customerName,
                                  salesInvoiceId: inv._id,
                                  invoiceNumber: inv.invoiceNumber,
                                })
                              }
                              className={canRestoreBill ? "" : "col-span-2"}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Return Product
                            </Button>
                          )}
                          {canRestoreBill && inv.status === "ISSUED" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setRestoreTarget(inv)}
                              className="border-[#F1B8B6] text-[#A93532] hover:bg-[#FDEEEE]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore Bill
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop History Table (>= md) */}
                  <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                        <tr>
                          <th className="px-3 py-2.5 font-medium">Invoice #</th>
                          <th className="px-3 py-2.5 font-medium">Date</th>
                          <th className="px-3 py-2.5 font-medium">
                            Retail Shop
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Sets / Pcs
                          </th>
                          <th className="px-3 py-2.5 font-medium">Mode</th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Total
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Paid
                          </th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Balance
                          </th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                          <th className="px-3 py-2.5 text-right font-medium">
                            Print
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4ECF2]">
                        {invoices.map((inv) => (
                          <tr key={inv._id} className="hover:bg-[#F7FAFC]/60">
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <Link
                                href={`/billing/${inv._id}`}
                                className="font-mono font-semibold text-[#1B679D] hover:underline"
                              >
                                {inv.invoiceNumber}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                              {formatDate(inv.invoiceDate)}
                            </td>
                            <td className="px-3 py-2.5">
                              <Link
                                href={`/customers/${inv.customerId}`}
                                className="font-semibold text-[#243447] hover:text-[#1B679D] hover:underline"
                              >
                                {inv.customerName}
                              </Link>
                              {inv.customerPhone && (
                                <p className="text-[11px] text-[#718096]">
                                  {inv.customerPhone}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                              {inv.totalSetCount > 0
                                ? `${inv.totalSetCount} sets • `
                                : ""}
                              {inv.totalPieces} pcs
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                              {inv.paymentMode.replaceAll("_", " ")}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                              {formatPaiseINR(inv.grandTotalPaise)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[#229B70]">
                              {formatPaiseINR(inv.paidAmountPaise)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums">
                              <span
                                className={
                                  inv.balanceDuePaise > 0
                                    ? "text-[#D99B32]"
                                    : "text-[#229B70]"
                                }
                              >
                                {formatPaiseINR(inv.balanceDuePaise)}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <StatusBadge
                                status={
                                  inv.status === "CANCELLED"
                                    ? "CANCELLED"
                                    : inv.paymentStatus
                                }
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right">
                              <div className="inline-flex items-start justify-end gap-1.5">
                                <SendWhatsAppButton
                                  mode="invoice"
                                  customerId={inv.customerId}
                                  customerName={inv.customerName}
                                  customerPhone={inv.customerPhone}
                                  shopSettings={bootstrap.shopSettings}
                                  source="INVOICE_HISTORY"
                                  label="WhatsApp"
                                  className="h-8 border-[#BFE6D6] bg-[#ECF8F3] px-2.5 text-xs text-[#166E4F] hover:bg-[#DCF2E9]"
                                  invoice={{
                                    _id: inv._id,
                                    invoiceNumber: inv.invoiceNumber,
                                    invoiceDate: inv.invoiceDate,
                                    grandTotalPaise: inv.grandTotalPaise,
                                    balanceDuePaise: inv.balanceDuePaise,
                                    status: inv.status,
                                    publicToken: inv.publicToken,
                                    publicTokenExpiresAt:
                                      inv.publicTokenExpiresAt,
                                    publicTokenRevokedAt:
                                      inv.publicTokenRevokedAt,
                                  }}
                                  onLinkGenerated={(created) =>
                                    setInvoices((prev) =>
                                      prev.map((row) =>
                                        row._id === inv._id
                                          ? {
                                              ...row,
                                              publicToken: created.publicToken,
                                              publicTokenExpiresAt:
                                                created.publicTokenExpiresAt,
                                              publicTokenRevokedAt: null,
                                            }
                                          : row
                                      )
                                    )
                                  }
                                />
                                {canCreateBill && inv.status === "ISSUED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      openReturnModal({
                                        customerId: inv.customerId,
                                        customerName: inv.customerName,
                                        salesInvoiceId: inv._id,
                                        invoiceNumber: inv.invoiceNumber,
                                      })
                                    }
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Return
                                  </Button>
                                )}
                                {canRestoreBill && inv.status === "ISSUED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setRestoreTarget(inv)}
                                    className="border-[#F1B8B6] text-[#A93532] hover:bg-[#FDEEEE]"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Restore
                                  </Button>
                                )}
                                <Button asChild size="sm" variant="outline">
                                  <Link href={`/print/invoices/${inv._id}`}>
                                    <Printer className="h-3.5 w-3.5" />
                                    Print
                                  </Link>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </SectionCard>
        </TabsContent>

        {/* TAB 3: PRODUCT RETURNS */}
        <TabsContent value="returns" className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              title="Posted Returns"
              value={returnSummary.totalReturns}
              icon={RotateCcw}
              tone="sky"
            />
            <StatCard
              title="Returned Shirts"
              value={`${returnSummary.totalReturnedPieces.toLocaleString("en-IN")} pcs`}
              icon={Shirt}
              tone="neutral"
            />
            <StatCard
              title="Total Return Value"
              value={formatPaiseINR(returnSummary.totalReturnPaise)}
              icon={Receipt}
              tone="success"
            />
          </div>

          <SectionCard
            title="Product Returns & Credit Notes"
            description="Returned wholesale shirts restocked into inventory or marked damaged, with automatic customer ledger adjustments."
            icon={RotateCcw}
            action={
              canCreateBill ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openReturnModal()}
                >
                  <Plus className="h-4 w-4" />
                  Return Product
                </Button>
              ) : undefined
            }
          >
            {salesReturns.length === 0 ? (
              <EmptyState
                icon={<RotateCcw className="h-6 w-6" />}
                title="No product returns recorded"
                description="Use Return Product above or click Return on any invoice to accept returned shirts and adjust stock."
                action={
                  canCreateBill ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openReturnModal()}
                    >
                      <RotateCcw className="h-4 w-4" />
                      Return Product
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-2.5">
                {salesReturns.map((ret) => (
                  <div
                    key={ret._id}
                    className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#1B679D]">
                            {ret.returnNumber}
                          </span>
                          <Link
                            href={`/customers/${ret.customerId}`}
                            className="font-semibold text-[#243447] hover:text-[#1B679D] hover:underline"
                          >
                            {ret.customerName}
                          </Link>
                          {ret.originalInvoiceNumber && (
                            <Badge variant="outline" className="text-[10px]">
                              Bill {ret.originalInvoiceNumber}
                            </Badge>
                          )}
                          <StatusBadge status={ret.status} />
                        </div>
                        <p className="mt-1 text-[#243447]">{ret.reason}</p>
                        <p className="mt-0.5 text-[11px] text-[#718096]">
                          {formatDate(ret.returnDate)} •{" "}
                          {ret.totalReturnedPieces} pcs returned •{" "}
                          {ret.refundMode.replaceAll("_", " ")}
                        </p>
                      </div>
                      <div className="text-right font-bold tabular-nums text-[#229B70]">
                        -{formatPaiseINR(ret.totalReturnPaise)}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#E4ECF2] pt-2">
                      {ret.items.map((it, i) => (
                        <Badge
                          key={`${it.productVariantId}-${i}`}
                          variant={it.restockable ? "secondary" : "warning"}
                          className="text-[10px]"
                        >
                          {it.productName} ({it.color} • {it.size}) ×{" "}
                          {it.returnedQty}{" "}
                          {it.restockable ? "Restocked" : "Damaged"}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </TabsContent>
      </Tabs>

      {/* Add New Retailer Dialog right inside Billing without leaving draft */}
      <CustomerFormDialog
        open={addCustomerOpen}
        onOpenChange={setAddCustomerOpen}
        editingCustomer={null}
        onSaved={handleCustomerCreated}
      />

      {/* Return Product Dialog */}
      <ReturnProductDialog
        open={returnOpen}
        onOpenChange={setReturnOpen}
        initialCustomerId={returnPrefill.customerId}
        initialCustomerName={returnPrefill.customerName}
        initialSalesInvoiceId={returnPrefill.salesInvoiceId}
        initialInvoiceNumber={returnPrefill.invoiceNumber}
        customers={bootstrap.customers}
        catalogProducts={bootstrap.catalogProducts}
        onRecorded={() => void refreshBootstrapAndHistory()}
      />

      {/* Restore / Cancel Bill Dialog */}
      <RestoreInvoiceDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRestoreTarget(null);
        }}
        invoice={restoreTarget}
        onRestored={() => {
          setRestoreTarget(null);
          void refreshBootstrapAndHistory();
        }}
      />
    </div>
  );
}
