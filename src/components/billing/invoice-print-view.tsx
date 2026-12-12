"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Link2Off,
  Loader2,
  Printer,
  Receipt,
  RotateCcw,
  ScrollText,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/ui/toast";
import { downloadInvoiceElementAsPdf } from "@/lib/invoice-pdf";
import { isPublicTokenActive } from "@/lib/whatsapp/tokens";
import { SendWhatsAppButton } from "@/components/whatsapp/send-whatsapp-button";
import { ReturnProductDialog } from "@/components/billing/return-product-dialog";
import { RestoreInvoiceDialog } from "@/components/billing/restore-invoice-dialog";
import { mergePrintSetLines } from "@/lib/domain/product-pricing";
import {
  amountInWordsINR,
  formatDate,
  formatPaiseINR,
  formatPlainINR,
  formatTime,
  normalizePrintFormat,
  type PrintFormatOption,
} from "@/lib/format";
import type {
  BillingShopHeaderDTO,
  SalesInvoiceDTO,
} from "@/services/billing.service";

interface InvoicePrintViewProps {
  invoice: SalesInvoiceDTO;
  shopSettings: BillingShopHeaderDTO;
  initialFormat?: PrintFormatOption;
  isConfirmation?: boolean;
  isDedicatedPrintPage?: boolean;
  isPublicView?: boolean;
  autoPrint?: boolean;
  backHref?: string;
  backLabel?: string;
  canReturn?: boolean;
  canRestore?: boolean;
  onNewInvoice?: () => void;
  onReturnRecorded?: () => void;
  onRestored?: (updatedInvoice: SalesInvoiceDTO) => void;
}

function getPageCssRule(format: PrintFormatOption): string {
  if (format === "CLASSIC" || format === "A4") {
    return "@media print { @page { size: A4 portrait; margin: 10mm; } }";
  }
  if (format === "THERMAL_80") {
    return "@media print { @page { size: 80mm auto; margin: 3mm 2.5mm; } }";
  }
  // A5 portrait
  return "@media print { @page { size: A5 portrait; margin: 7mm; } }";
}

function getPaymentStatusLabel(invoice: SalesInvoiceDTO): string {
  if (invoice.status === "CANCELLED") return "Cancelled";
  if (invoice.paymentStatus === "PAID") return "Paid in Full";
  if (invoice.paymentStatus === "PARTIAL") return "Partially Paid";
  return "Unpaid / Credit";
}

function getInvoiceTypeLabel(invoice: SalesInvoiceDTO): string {
  if (invoice.gstEnabled) {
    return invoice.isInterState
      ? "Wholesale Tax Invoice (Inter-State IGST)"
      : "Wholesale Tax Invoice (Intra-State)";
  }
  return "Wholesale Commercial Bill";
}

function CommercialLogo({
  logoUrl,
  companyName,
  compact = false,
}: {
  logoUrl?: string;
  companyName: string;
  compact?: boolean;
}) {
  if (logoUrl && logoUrl.trim().length > 0) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={`${companyName} logo`}
        className={
          compact
            ? "h-8 w-8 shrink-0 rounded border border-[#D6EAF8] bg-white object-contain p-0.5"
            : "h-11 w-11 shrink-0 rounded-md border border-[#D6EAF8] bg-white object-contain p-0.5 print:h-9 print:w-9"
        }
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={
        compact
          ? "flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#A8D5F0] bg-[#F4FAFE] text-[#1D3557]"
          : "flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#A8D5F0] bg-[#F4FAFE] text-[#1D3557] print:h-9 print:w-9"
      }
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={compact ? "h-4 w-4" : "h-5 w-5"}
      >
        <path
          d="M8.2 4.5L12 6.8L15.8 4.5L20 7.2L18.4 11.4L16.4 10.6V19.5H7.6V10.6L5.6 11.4L4 7.2L8.2 4.5Z"
          stroke="#1D3557"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M12 6.8V19.5"
          stroke="#2787C9"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function InvoicePrintView({
  invoice,
  shopSettings,
  initialFormat,
  isConfirmation = false,
  isDedicatedPrintPage = false,
  isPublicView = false,
  autoPrint = false,
  backHref = "/billing",
  backLabel = "Back to Wholesale Billing",
  canReturn = false,
  canRestore = false,
  onNewInvoice,
  onReturnRecorded,
  onRestored,
}: InvoicePrintViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [returnOpen, setReturnOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [revokingLink, setRevokingLink] = useState(false);
  const [linkState, setLinkState] = useState<{
    publicToken?: string;
    publicTokenExpiresAt?: string | null;
    publicTokenRevokedAt?: string | null;
  }>({
    publicToken: invoice.publicToken,
    publicTokenExpiresAt: invoice.publicTokenExpiresAt,
    publicTokenRevokedAt: invoice.publicTokenRevokedAt,
  });
  const invoiceArticleRef = useRef<HTMLElement | null>(null);
  const settingsFmt = shopSettings.defaultPrintFormat;
  const fallbackFmt: PrintFormatOption =
    settingsFmt === "THERMAL_80" || settingsFmt === "A4"
      ? settingsFmt
      : "CLASSIC";
  const defaultFmt = normalizePrintFormat(initialFormat ?? fallbackFmt, "CLASSIC");
  const [printFormat, setPrintFormat] = useState<PrintFormatOption>(defaultFmt);
  const styleElementId = useId();

  const pageCssRule = useMemo(() => getPageCssRule(printFormat), [printFormat]);

  // Keep <head> @page rule synchronized cleanly for Chrome & Safari
  useEffect(() => {
    const id = `vf-invoice-page-rule-${styleElementId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    let styleEl = document.getElementById(id) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = id;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = pageCssRule;
    return () => {
      styleEl?.remove();
    };
  }, [pageCssRule, styleElementId]);

  function triggerBrowserPrint() {
    const styleId = `vf-invoice-page-rule-${styleElementId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = getPageCssRule(printFormat);

    const prevTitle = document.title;
    document.title = `${invoice.invoiceNumber} — ${shopSettings.companyName}`;

    const restoreTitle = () => {
      document.title = prevTitle;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);

    window.requestAnimationFrame(() => {
      window.print();
    });
  }

  async function handleDownloadPdf() {
    if (downloadingPdf) return;
    const articleEl = invoiceArticleRef.current;
    if (!articleEl) {
      toast({
        variant: "error",
        title: "Invoice preview is not ready yet",
      });
      return;
    }

    setDownloadingPdf(true);
    try {
      const filename = await downloadInvoiceElementAsPdf({
        element: articleEl,
        format: printFormat,
        invoiceNumber: invoice.invoiceNumber,
        customerName: invoice.customerName,
      });
      toast({
        variant: "success",
        title: `Downloaded ${filename}`,
      });
    } catch (error) {
      console.error("Failed to download invoice PDF:", error);
      toast({
        variant: "error",
        title: "Could not generate PDF",
        description: "Please try again or use Print Invoice.",
      });
    } finally {
      setDownloadingPdf(false);
    }
  }

  const hasActiveShareLink = isPublicTokenActive({
    status: invoice.status,
    publicToken: linkState.publicToken,
    publicTokenExpiresAt: linkState.publicTokenExpiresAt,
    publicTokenRevokedAt: linkState.publicTokenRevokedAt,
  });

  async function handleRevokeShareLink() {
    if (revokingLink) return;
    setRevokingLink(true);
    try {
      const res = await fetch(
        `/api/billing/invoices/${invoice._id}/public-link`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "revoke" }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not revoke public link",
          description: data?.error || "Try again shortly.",
        });
        return;
      }
      setLinkState({
        publicToken: undefined,
        publicTokenExpiresAt: data?.publicTokenExpiresAt ?? null,
        publicTokenRevokedAt:
          data?.publicTokenRevokedAt ?? new Date().toISOString(),
      });
      toast({
        variant: "success",
        title: "Public bill link revoked",
        description: "The previous /i/ link will no longer open.",
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Failed to revoke public link.",
      });
    } finally {
      setRevokingLink(false);
    }
  }

  useEffect(() => {
    if (!autoPrint) return;
    const timer = setTimeout(() => {
      window.print();
    }, 300);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  const sellerLocation = [
    shopSettings.address,
    shopSettings.city,
    shopSettings.state
      ? `${shopSettings.state}${shopSettings.stateCode ? ` (${shopSettings.stateCode})` : ""}${shopSettings.pincode ? ` - ${shopSettings.pincode}` : ""}`
      : shopSettings.pincode || "",
  ]
    .filter(Boolean)
    .join(", ");

  const buyerLocationParts = [
    invoice.customerVillage ? `Village: ${invoice.customerVillage}` : "",
    invoice.customerCity &&
    invoice.customerCity.toLowerCase() !==
      (invoice.customerVillage || "").toLowerCase()
      ? invoice.customerCity
      : "",
    invoice.customerDistrict ? `Dist. ${invoice.customerDistrict}` : "",
    invoice.customerState
      ? `${invoice.customerState}${invoice.customerStateCode ? ` (${invoice.customerStateCode})` : ""}`
      : "",
  ].filter(Boolean);

  const amountWords = useMemo(
    () => amountInWordsINR(invoice.grandTotalPaise),
    [invoice.grandTotalPaise]
  );

  const dedicatedPrintUrl = `/print/invoices/${invoice._id}?format=${
    printFormat === "CLASSIC"
      ? "classic"
      : printFormat === "THERMAL_80"
        ? "thermal80"
        : printFormat === "A4"
          ? "a4"
          : "a5"
  }`;

  const returnPolicyText =
    shopSettings.returnPolicy?.trim() ||
    "Manufacturing defect or size-mix discrepancy exchange within 7 days of delivery with original tags & intact packing.";

  const termsText = shopSettings.termsAndConditions?.trim() || "";

  const isClassic = printFormat === "CLASSIC";
  const isThermal = printFormat === "THERMAL_80";
  const isA5 = printFormat === "A5";

  // Print lines never show colour — show category, unit piece price, set price, qty & total amount
  const printSetLines = useMemo(() => {
    return mergePrintSetLines(invoice.sizeSetLines).map((line) => {
      const rates = line.unitRatesPaise;
      const unitPriceLabel =
        rates.length === 0
          ? formatPlainINR(
              Math.round(line.setRatePaise / Math.max(1, line.piecesPerSet))
            )
          : rates.length === 1
            ? formatPlainINR(rates[0])
            : `${formatPlainINR(rates[0])}–${formatPlainINR(rates[rates.length - 1])}`;
      const unitPriceCurrencyLabel =
        rates.length === 0
          ? formatPaiseINR(
              Math.round(line.setRatePaise / Math.max(1, line.piecesPerSet))
            )
          : rates.length === 1
            ? formatPaiseINR(rates[0])
            : `${formatPaiseINR(rates[0])}–${formatPaiseINR(rates[rates.length - 1])}`;

      return {
        ...line,
        unitPriceLabel,
        unitPriceCurrencyLabel,
      };
    });
  }, [invoice.sizeSetLines]);

  const printLooseLines = useMemo(() => {
    const byKey = new Map<string, SalesInvoiceDTO["looseLines"][number]>();
    for (const line of invoice.looseLines) {
      const lineDiscPaise = line.lineDiscountPaise ?? line.discountPaise ?? 0;
      const discBps =
        line.grossAmountPaise > 0
          ? Math.round((lineDiscPaise * 10000) / line.grossAmountPaise)
          : 0;
      const categoryLabel = line.category?.trim() || "Shirts";
      const key = `${line.productStyleId}::${categoryLabel.toLowerCase()}::${line.size.toUpperCase()}::${line.ratePerPiecePaise}::${line.gstRate}::${discBps}`;

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          ...line,
          category: categoryLabel,
          color: "",
        });
      } else {
        existing.quantity += line.quantity;
        existing.grossAmountPaise += line.grossAmountPaise;
        existing.lineDiscountPaise += line.lineDiscountPaise;
        existing.discountPaise += line.discountPaise;
        existing.taxableAmountPaise += line.taxableAmountPaise;
        existing.cgstPaise += line.cgstPaise;
        existing.sgstPaise += line.sgstPaise;
        existing.igstPaise += line.igstPaise;
        existing.lineTotalPaise += line.lineTotalPaise;
      }
    }
    return Array.from(byKey.values());
  }, [invoice.looseLines]);

  const classicRows = useMemo(() => {
    const rows: Array<{
      key: string;
      category: string;
      description: string;
      unitRate: string;
      setRate: string;
      qty: string;
      discPct: string;
      amount: string;
      amountPaise: number;
    }> = [];

    printSetLines.forEach((line, idx) => {
      const sizesSummary = line.variantBreakdown
        .map((vb) => `${vb.size}×${vb.totalQty}`)
        .join(", ");
      const gstSuffix =
        invoice.gstEnabled && line.gstRate > 0 ? ` (GST ${line.gstRate}%)` : "";
      const lineDiscPaise = line.lineDiscountPaise ?? line.discountPaise ?? 0;
      const lineNetPaise = Math.max(0, line.grossAmountPaise - lineDiscPaise);
      const discPct =
        lineDiscPaise > 0 && line.grossAmountPaise > 0
          ? `${((lineDiscPaise * 100) / line.grossAmountPaise)
              .toFixed(1)
              .replace(/\.0$/, "")}%`
          : "";
      const categoryLabel = line.category || "Shirts";
      rows.push({
        key: `classic-set-${line.sizeSetId}-${idx}`,
        category: categoryLabel,
        description: `${categoryLabel} — ${line.productName} (${line.styleCode}) | ${line.setName}${sizesSummary ? ` [${sizesSummary}]` : ""}${gstSuffix}`,
        unitRate: line.unitPriceLabel,
        setRate: formatPlainINR(line.setRatePaise),
        qty: `${line.setCount} ${line.setCount === 1 ? "Set" : "Sets"} (${line.totalPieces} Pcs)`,
        discPct,
        amount: formatPlainINR(lineNetPaise),
        amountPaise: lineNetPaise,
      });
    });

    printLooseLines.forEach((line, idx) => {
      const gstSuffix =
        invoice.gstEnabled && line.gstRate > 0 ? ` (GST ${line.gstRate}%)` : "";
      const lineDiscPaise = line.lineDiscountPaise ?? line.discountPaise ?? 0;
      const lineNetPaise = Math.max(0, line.grossAmountPaise - lineDiscPaise);
      const discPct =
        lineDiscPaise > 0 && line.grossAmountPaise > 0
          ? `${((lineDiscPaise * 100) / line.grossAmountPaise)
              .toFixed(1)
              .replace(/\.0$/, "")}%`
          : "";
      const categoryLabel = line.category || "Shirts";
      rows.push({
        key: `classic-loose-${line.productVariantId}-${idx}`,
        category: categoryLabel,
        description: `${categoryLabel} — ${line.productName} (${line.styleCode}) | Loose Size ${line.size}${gstSuffix}`,
        unitRate: formatPlainINR(line.ratePerPiecePaise),
        setRate: "—",
        qty: `${line.quantity} Pcs`,
        discPct,
        amount: formatPlainINR(lineNetPaise),
        amountPaise: lineNetPaise,
      });
    });

    return rows;
  }, [printSetLines, printLooseLines, invoice.gstEnabled]);

  const classicSubtotalPaise = useMemo(
    () => classicRows.reduce((sum, r) => sum + r.amountPaise, 0),
    [classicRows]
  );
  const classicBillDiscountPaise = invoice.billDiscountPaise ?? 0;
  const classicTotalRowSlots = Math.max(16, classicRows.length);

  const classicCompanyName = (shopSettings.companyName || "YASHODHAN").toUpperCase();
  const classicSubtitle = (
    shopSettings.businessCategory || "CLOTHING WHOLESALER"
  ).toUpperCase();
  const classicShopLocation = useMemo(() => {
    const parts: string[] = [];
    for (const raw of [
      shopSettings.address,
      shopSettings.village,
      shopSettings.city,
    ]) {
      const clean = (raw || "").trim();
      if (!clean) continue;
      if (!parts.some((p) => p.toLowerCase().includes(clean.toLowerCase()))) {
        parts.push(clean);
      }
    }
    return parts.join(", ") || "Tasgaon - Manerajuri Road";
  }, [shopSettings.address, shopSettings.village, shopSettings.city]);

  const classicCustomerAddress = useMemo(() => {
    const parts: string[] = [];
    for (const raw of [
      invoice.customerAddress,
      invoice.customerVillage,
      invoice.customerCity,
      invoice.customerDistrict,
      invoice.customerState,
    ]) {
      const clean = (raw || "").trim();
      if (!clean) continue;
      if (
        !parts.some(
          (p) =>
            p.toLowerCase() === clean.toLowerCase() ||
            p.toLowerCase().includes(clean.toLowerCase())
        )
      ) {
        parts.push(clean);
      }
    }
    return parts.join(", ");
  }, [
    invoice.customerAddress,
    invoice.customerVillage,
    invoice.customerCity,
    invoice.customerDistrict,
    invoice.customerState,
  ]);

  const classicPlace =
    invoice.place ||
    invoice.customerVillage ||
    invoice.customerCity ||
    shopSettings.city ||
    shopSettings.village ||
    "Tasgaon";

  const activeClassicPayLabel =
    invoice.paymentMode === "CASH"
      ? "Cash"
      : invoice.paymentMode === "UPI"
        ? "UPI"
        : invoice.paymentMode === "BANK_TRANSFER" ||
            invoice.paymentMode === "CHEQUE"
          ? "Bank"
          : invoice.paymentMode === "CREDIT"
            ? "Credit"
            : "";

  return (
    <div className="min-w-0 space-y-3 print:space-y-0">
      {/* Inline print page rule for zero-flash SSR printing */}
      <style dangerouslySetInnerHTML={{ __html: pageCssRule }} />

      {/* Screen Toolbar / Navigation / Format Switcher (Never Printed) */}
      <div className="no-print space-y-3">
        {!isPublicView && (isConfirmation && !isDedicatedPrintPage ? (
          <div className="rounded-xl border border-[#BFE6D6] bg-[#ECF8F3] p-4 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#229B70] text-white">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#166E4F] sm:text-lg">
                    Invoice {invoice.invoiceNumber} Saved &amp; Posted
                  </h2>
                  <p className="text-xs text-[#166E4F]/90 sm:text-sm">
                    Deducted {invoice.totalPieces} shirt piece(s) from finished
                    inventory and updated{" "}
                    <strong>{invoice.customerName}</strong>&apos;s ledger.
                    {invoice.paymentReceiptNumber
                      ? ` Receipt ${invoice.paymentReceiptNumber} recorded.`
                      : ""}
                  </p>
                </div>
              </div>
              <Badge variant="success" className="w-fit font-mono text-xs">
                {invoice.paymentStatus}
              </Badge>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href={backHref}
              className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#1B679D] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
            {isDedicatedPrintPage && (
              <span className="font-mono text-xs text-[#556477]">
                Dedicated Print View • {invoice.invoiceNumber}
              </span>
            )}
          </div>
        ))}

        {/* Controls Bar: Format Switcher + Print / Save PDF / Actions */}
        <div className="flex flex-col gap-3 rounded-xl border border-[#E4ECF2] bg-white p-3 shadow-[0_1px_2px_rgba(36,52,71,0.04)] lg:flex-row lg:items-center lg:justify-between">
          {/* Paper Format Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-[#556477]">
              Paper Size:
            </span>
            <button
              type="button"
              onClick={() => setPrintFormat("CLASSIC")}
              aria-pressed={printFormat === "CLASSIC"}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                printFormat === "CLASSIC"
                  ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                  : "border-[#E4ECF2] bg-[#F7FAFC] text-[#556477] hover:bg-white hover:text-[#243447]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Classic Bill (Default)
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat("A5")}
              aria-pressed={printFormat === "A5"}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                printFormat === "A5"
                  ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                  : "border-[#E4ECF2] bg-[#F7FAFC] text-[#556477] hover:bg-white hover:text-[#243447]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              A5 Detailed
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat("A4")}
              aria-pressed={printFormat === "A4"}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                printFormat === "A4"
                  ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                  : "border-[#E4ECF2] bg-[#F7FAFC] text-[#556477] hover:bg-white hover:text-[#243447]"
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              A4 Detailed
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat("THERMAL_80")}
              aria-pressed={printFormat === "THERMAL_80"}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                printFormat === "THERMAL_80"
                  ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                  : "border-[#E4ECF2] bg-[#F7FAFC] text-[#556477] hover:bg-white hover:text-[#243447]"
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              80mm Thermal
            </button>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Button
              type="button"
              size="sm"
              onClick={() => triggerBrowserPrint()}
              className="min-h-10"
            >
              <Printer className="h-4 w-4" />
              Print Invoice
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="min-h-10"
            >
              {downloadingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {downloadingPdf ? "Saving PDF..." : "Save as PDF"}
            </Button>

            {!isDedicatedPrintPage && !isPublicView && (
              <SendWhatsAppButton
                mode="invoice"
                customerId={invoice.customerId}
                customerName={invoice.customerName}
                customerPhone={invoice.customerPhone}
                shopSettings={shopSettings}
                source="INVOICE_DETAIL"
                className="min-h-10 border-[#BFE6D6] bg-[#ECF8F3] text-[#166E4F] hover:bg-[#DCF2E9]"
                invoice={{
                  _id: invoice._id,
                  invoiceNumber: invoice.invoiceNumber,
                  invoiceDate: invoice.invoiceDate,
                  grandTotalPaise: invoice.grandTotalPaise,
                  balanceDuePaise: invoice.balanceDuePaise,
                  status: invoice.status,
                  publicToken: linkState.publicToken,
                  publicTokenExpiresAt: linkState.publicTokenExpiresAt,
                  publicTokenRevokedAt: linkState.publicTokenRevokedAt,
                }}
                onLinkGenerated={(created) =>
                  setLinkState({
                    publicToken: created.publicToken,
                    publicTokenExpiresAt: created.publicTokenExpiresAt,
                    publicTokenRevokedAt: null,
                  })
                }
              />
            )}

            {!isDedicatedPrintPage &&
              !isPublicView &&
              hasActiveShareLink &&
              (canReturn || canRestore) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={revokingLink}
                  onClick={() => void handleRevokeShareLink()}
                  className="min-h-10 border-[#F1B8B6] text-[#A93532] hover:bg-[#FDEEEE]"
                >
                  <Link2Off className="h-4 w-4" />
                  {revokingLink ? "Revoking..." : "Revoke Bill Link"}
                </Button>
              )}

            {!isDedicatedPrintPage && !isPublicView && (
              <Button
                asChild
                type="button"
                size="sm"
                variant="outline"
                className="col-span-2 min-h-10 sm:col-span-1"
              >
                <Link href={dedicatedPrintUrl}>
                  <ExternalLink className="h-4 w-4" />
                  Dedicated Print Page
                </Link>
              </Button>
            )}

            {!isDedicatedPrintPage &&
              !isPublicView &&
              (onNewInvoice ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onNewInvoice}
                  className="min-h-10"
                >
                  <FilePlus2 className="h-4 w-4" />
                  New Invoice
                </Button>
              ) : (
                <Button
                  asChild
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-10"
                >
                  <Link href={`/billing?customerId=${invoice.customerId}`}>
                    <FilePlus2 className="h-4 w-4" />
                    New Invoice
                  </Link>
                </Button>
              ))}

            {!isDedicatedPrintPage &&
              !isPublicView &&
              canReturn &&
              invoice.status === "ISSUED" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setReturnOpen(true)}
                  className="min-h-10"
                >
                  <RotateCcw className="h-4 w-4" />
                  Return Product
                </Button>
              )}

            {!isDedicatedPrintPage &&
              !isPublicView &&
              canRestore &&
              invoice.status === "ISSUED" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRestoreOpen(true)}
                  className="min-h-10 border-[#F1B8B6] text-[#A93532] hover:bg-[#FDEEEE]"
                >
                  <RotateCcw className="h-4 w-4" />
                  Restore Bill
                </Button>
              )}

            {!isDedicatedPrintPage && !isPublicView && (
              <Button
                asChild
                type="button"
                size="sm"
                variant="outline"
                className="min-h-10"
              >
                <Link href={`/customers/${invoice.customerId}`}>
                  <UserCheck className="h-4 w-4" />
                  Customer Account
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {canReturn && !isDedicatedPrintPage && !isPublicView && (
        <ReturnProductDialog
          open={returnOpen}
          onOpenChange={setReturnOpen}
          initialCustomerId={invoice.customerId}
          initialCustomerName={invoice.customerName}
          initialSalesInvoiceId={invoice._id}
          initialInvoiceNumber={invoice.invoiceNumber}
          lockCustomer
          onRecorded={() => {
            onReturnRecorded?.();
            router.refresh();
          }}
        />
      )}

      {canRestore && !isDedicatedPrintPage && !isPublicView && (
        <RestoreInvoiceDialog
          open={restoreOpen}
          onOpenChange={setRestoreOpen}
          invoice={invoice}
          onRestored={(updated) => {
            onRestored?.(updated);
            router.refresh();
          }}
        />
      )}

      {/* ================================================================= */}
      {/* PRINTABLE COMMERCIAL WHOLESALE INVOICE CANVAS                     */}
      {/* ================================================================= */}
      <div className="w-full min-w-0 overflow-x-auto pb-2 print:overflow-visible print:pb-0">
        {isClassic ? (
          /* --------------------------------------------------------------- */
          /* FORMAT 0 (DEFAULT): YASHODHAN WHOLESALER PRINT TEMPLATE (A4)    */
          /* --------------------------------------------------------------- */
          <article
            ref={invoiceArticleRef}
            aria-label={`Wholesale invoice ${invoice.invoiceNumber} (Yashodhan Wholesaler Bill)`}
            data-print-format="CLASSIC"
            className="print-container mx-auto w-[794px] max-w-none bg-white font-sans text-[11px] leading-snug text-[#1F2937] shadow-[0_2px_10px_rgba(31,42,55,0.08)] sm:w-full sm:max-w-[210mm] print:w-full print:max-w-none print:text-[10px] print:shadow-none"
          >
            <div className="border border-[#D1D5DB] bg-white px-6 py-5 print:border-none print:p-0">
              {/* Top Dark-Navy & Gold Brand Header */}
              <header className="flex flex-wrap items-start justify-between gap-4 border-b-[3px] border-[#B69256] bg-[#212D3A] px-6 py-4 text-white print:px-5 print:py-3.5">
                <div className="min-w-0 space-y-1">
                  <h1 className="text-[24px] font-extrabold uppercase tracking-wide leading-none text-white print:text-[22px]">
                    {classicCompanyName}
                  </h1>
                  <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-[#D4AF6A]">
                    {classicSubtitle}
                  </p>
                  <p className="pt-0.5 text-[11px] font-medium text-[#E5E7EB]">
                    {classicShopLocation}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.09em] text-[#D4AF6A]">
                    CONTACT
                  </p>
                  <p className="mt-0.5 text-[19px] font-extrabold tracking-wide leading-none text-white tabular-nums print:text-[17px]">
                    {shopSettings.phone || "9371585845"}
                  </p>
                  <div className="mt-2 flex items-baseline justify-end gap-1.5 text-[10.5px] text-[#E5E7EB]">
                    <span className="font-medium">GSTIN:</span>
                    <span
                      className={`inline-block min-w-[120px] border-b border-[#94A3B8] pb-0.5 text-center font-mono font-semibold ${
                        shopSettings.gstin ? "text-white" : "text-transparent"
                      }`}
                    >
                      {shopSettings.gstin || "\u00A0"}
                    </span>
                  </div>
                </div>
              </header>

              {/* Centered INVOICE Title */}
              <div className="border-b border-[#D1D5DB] py-2 text-center">
                <h2 className="text-[16px] font-extrabold uppercase tracking-[0.12em] text-[#212D3A]">
                  INVOICE
                </h2>
              </div>

              {/* Two-Column Customer Details & Bill Details Card */}
              <section className="vf-invoice-avoid-break mt-3 grid grid-cols-12 border border-[#D1D5DB] bg-[#F7F8FA]">
                <div className="col-span-7 space-y-1.5 border-r border-[#D1D5DB] px-3.5 py-2.5">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#9E7B42]">
                    CUSTOMER DETAILS
                  </p>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[74px] shrink-0 font-semibold text-[#374151]">
                      Name / Firm:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 font-semibold text-[#111827]">
                      {invoice.customerName || "\u00A0"}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[74px] shrink-0 font-semibold text-[#374151]">
                      Address:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-[#111827]">
                      {classicCustomerAddress || "\u00A0"}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[74px] shrink-0 font-semibold text-[#374151]">
                      GSTIN:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 font-mono font-semibold text-[#111827]">
                      {invoice.customerGstin || "\u00A0"}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[74px] shrink-0 font-semibold text-[#374151]">
                      Mobile:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 font-semibold tabular-nums text-[#111827]">
                      {!isPublicView && invoice.customerPhone ? invoice.customerPhone : "\u00A0"}
                    </span>
                  </div>
                </div>

                <div className="col-span-5 space-y-1.5 px-3.5 py-2.5">
                  <p className="text-right text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#9E7B42]">
                    BILL DETAILS
                  </p>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[56px] shrink-0 text-right font-semibold text-[#374151]">
                      Bill No.:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-mono font-bold text-[#111827]">
                      {invoice.invoiceNumber}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[56px] shrink-0 text-right font-semibold text-[#374151]">
                      Date:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-semibold text-[#111827]">
                      {formatDate(
                        invoice.invoiceDate,
                        shopSettings.dateFormat ?? "DD/MM/YYYY",
                        shopSettings.timeZone
                      )}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[56px] shrink-0 text-right font-semibold text-[#374151]">
                      Time:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-semibold text-[#111827]">
                      {formatTime(invoice.createdAt, shopSettings.timeZone)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-[10.5px]">
                    <span className="w-[56px] shrink-0 text-right font-semibold text-[#374151]">
                      Place:
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-semibold text-[#111827]">
                      {classicPlace || "\u00A0"}
                    </span>
                  </div>
                </div>
              </section>

              {/* 7-Column Item Table (Dark Header, Zebra Rows, Minimum 16 Rows; No Colour Shown) */}
              <section className="mt-3.5">
                <table className="vf-invoice-table w-full table-fixed border-collapse border border-[#D1D5DB] text-[10px] print:text-[9px]">
                  <colgroup>
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "33.5%" }} />
                    <col style={{ width: "11.5%" }} />
                    <col style={{ width: "11.5%" }} />
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "8.5%" }} />
                    <col style={{ width: "15.5%" }} />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#212D3A] text-[9px] font-bold uppercase tracking-wider text-white">
                      <th className="border border-[#334155] px-1 py-2 text-center">
                        S.N.
                      </th>
                      <th className="border border-[#334155] px-2 py-2 text-left leading-tight">
                        CATEGORY &amp; DESCRIPTION
                      </th>
                      <th className="border border-[#334155] px-1 py-2 text-right leading-tight">
                        UNIT / PC (₹)
                      </th>
                      <th className="border border-[#334155] px-1 py-2 text-right leading-tight">
                        SET PRICE (₹)
                      </th>
                      <th className="border border-[#334155] px-1 py-2 text-center">
                        QTY.
                      </th>
                      <th className="border border-[#334155] px-1 py-2 text-center">
                        DISC. %
                      </th>
                      <th className="border border-[#334155] px-1.5 py-2 text-right">
                        AMOUNT (₹)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: classicTotalRowSlots }).map((_, idx) => {
                      const row = classicRows[idx];
                      const isShaded = idx % 2 === 1;
                      return (
                        <tr
                          key={row?.key ?? `classic-empty-${idx}`}
                          className={isShaded ? "bg-[#F5F6F8]" : "bg-white"}
                        >
                          <td className="border border-[#D1D5DB] px-1 py-1.5 text-center tabular-nums text-[#4B5563] print:py-1">
                            {idx + 1}
                          </td>
                          <td className="border border-[#D1D5DB] px-2 py-1.5 break-words font-medium text-[#111827] print:py-1">
                            {row ? row.description : "\u00A0"}
                          </td>
                          <td className="border border-[#D1D5DB] px-1 py-1.5 text-right tabular-nums text-[#1F2937] print:py-1">
                            {row ? row.unitRate : ""}
                          </td>
                          <td className="border border-[#D1D5DB] px-1 py-1.5 text-right tabular-nums text-[#1F2937] print:py-1">
                            {row ? row.setRate : ""}
                          </td>
                          <td className="border border-[#D1D5DB] px-1 py-1.5 text-center tabular-nums text-[#1F2937] print:py-1">
                            {row ? row.qty : ""}
                          </td>
                          <td className="border border-[#D1D5DB] px-1 py-1.5 text-right tabular-nums text-[#1F2937] print:py-1">
                            {row ? row.discPct : ""}
                          </td>
                          <td className="border border-[#D1D5DB] px-1.5 py-1.5 text-right font-semibold tabular-nums text-[#111827] print:py-1">
                            {row ? row.amount : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              {/* Amount in Words, Payment Mode & Totals Summary */}
              <section className="vf-invoice-avoid-break mt-3 grid grid-cols-12 items-start gap-6">
                <div className="col-span-7 space-y-2.5 pt-0.5">
                  <div>
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#9E7B42]">
                      AMOUNT IN WORDS
                    </p>
                    <p className="mt-1.5 border-b border-[#6B7280] pb-1 text-[10.5px] font-semibold text-[#111827]">
                      {amountInWordsINR(invoice.grandTotalPaise)}
                    </p>
                  </div>

                  <div className="pt-0.5 text-[10.5px] text-[#374151]">
                    <span className="font-semibold">Payment Mode: </span>
                    {(["Cash", "UPI", "Bank", "Credit"] as const).map(
                      (modeOpt, i) => {
                        const isActive = activeClassicPayLabel === modeOpt;
                        return (
                          <React.Fragment key={modeOpt}>
                            {i > 0 && (
                              <span className="mx-1 text-[#9CA3AF]">/</span>
                            )}
                            <span
                              className={
                                isActive
                                  ? "rounded bg-[#212D3A] px-1.5 py-0.5 font-bold text-white"
                                  : "text-[#4B5563]"
                              }
                            >
                              {modeOpt}
                            </span>
                          </React.Fragment>
                        );
                      }
                    )}
                    {invoice.paymentMode === "CHEQUE" && (
                      <span className="ml-1.5 text-[9.5px] font-semibold text-[#212D3A]">
                        (Cheque)
                      </span>
                    )}
                  </div>

                  {(invoice.paidAmountPaise > 0 || invoice.balanceDuePaise > 0) && (
                    <p className="text-[10px] text-[#4B5563] tabular-nums">
                      Paid: <strong className="text-[#111827]">₹{formatPlainINR(invoice.paidAmountPaise)}</strong>
                      {invoice.balanceDuePaise > 0 && (
                        <>
                          {" "}• Balance Due:{" "}
                          <strong className="text-[#9E7B42]">
                            ₹{formatPlainINR(invoice.balanceDuePaise)}
                          </strong>
                        </>
                      )}
                      {invoice.paymentReferenceNo
                        ? ` • Ref: ${invoice.paymentReferenceNo}`
                        : ""}
                    </p>
                  )}
                </div>

                <div className="col-span-5 space-y-1 text-[10.5px] tabular-nums">
                  <div className="flex items-baseline gap-2">
                    <span className="w-[138px] shrink-0 text-right text-[#4B5563]">
                      Subtotal
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-semibold text-[#111827]">
                      {formatPlainINR(classicSubtotalPaise)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="w-[138px] shrink-0 text-right text-[#4B5563]">
                      Less: Discount
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-medium text-[#111827]">
                      {formatPlainINR(classicBillDiscountPaise)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="w-[138px] shrink-0 text-right text-[#4B5563]">
                      Tax / GST (if applicable)
                    </span>
                    <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-medium text-[#111827]">
                      {invoice.gstEnabled
                        ? invoice.taxMode === "INCLUSIVE"
                          ? `Incl. ${formatPlainINR(invoice.totalGstPaise)}`
                          : formatPlainINR(invoice.totalGstPaise)
                        : "0.00"}
                    </span>
                  </div>
                  {invoice.roundOffPaise !== 0 && (
                    <div className="flex items-baseline gap-2">
                      <span className="w-[138px] shrink-0 text-right text-[#4B5563]">
                        ROUND OFF
                      </span>
                      <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-right font-medium text-[#111827]">
                        {invoice.roundOffPaise > 0
                          ? `+${formatPlainINR(invoice.roundOffPaise)}`
                          : formatPlainINR(invoice.roundOffPaise)}
                      </span>
                    </div>
                  )}
                  <div className="mt-1.5 flex items-baseline gap-2 border-t-[1.5px] border-[#B69256] pt-1.5">
                    <span className="w-[138px] shrink-0 text-right text-[11.5px] font-extrabold uppercase tracking-wide text-[#212D3A]">
                      GRAND TOTAL
                    </span>
                    <span className="min-w-0 flex-1 text-right text-[13px] font-extrabold text-[#212D3A]">
                      ₹ {formatPlainINR(invoice.grandTotalPaise)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Footer: Remarks / Terms, Received By, Authorized Signatory & Thank You */}
              <footer className="vf-invoice-avoid-break mt-4 border-t-[1.5px] border-[#B69256] pt-2.5">
                <div className="flex items-baseline gap-2 text-[10px]">
                  <span className="shrink-0 font-bold uppercase tracking-[0.06em] text-[#9E7B42]">
                    REMARKS / TERMS:
                  </span>
                  <span className="min-w-0 flex-1 border-b border-[#6B7280] pb-0.5 text-[#374151]">
                    {invoice.notes || termsText || "\u00A0"}
                  </span>
                </div>

                <div className="mt-5 flex items-end justify-between gap-6 text-[10.5px]">
                  <div className="flex items-baseline gap-2">
                    <span className="shrink-0 font-medium text-[#374151]">
                      Received By:
                    </span>
                    <span className="inline-block min-w-[175px] border-b border-[#6B7280] pb-0.5 font-semibold text-[#111827]">
                      {invoice.receivedBy || "\u00A0"}
                    </span>
                  </div>

                  <div className="text-right">
                    <p className="font-bold text-[#212D3A]">
                      For {classicCompanyName}
                    </p>
                    <p className="mt-5 text-[10px] text-[#6B7280]">
                      Authorized Signatory
                    </p>
                  </div>
                </div>

                <div className="mt-4 text-center">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#9E7B42]">
                    THANK YOU FOR YOUR BUSINESS
                  </p>
                  <p className="mt-0.5 text-[9.5px] text-[#6B7280]">
                    {classicCompanyName} | {shopSettings.phone || "9371585845"} |{" "}
                    {classicShopLocation}
                  </p>
                </div>
              </footer>
            </div>
          </article>
        ) : isThermal ? (
          /* --------------------------------------------------------------- */
          /* FORMAT 3: 80MM THERMAL RECEIPT FORMAT                           */
          /* --------------------------------------------------------------- */
          <article
            ref={invoiceArticleRef}
            aria-label={`Wholesale invoice ${invoice.invoiceNumber} (80mm thermal)`}
            data-print-format="THERMAL_80"
            className="print-container mx-auto w-[302px] max-w-full rounded-lg border border-[#D6EAF8] bg-white p-3 text-[11px] leading-snug text-[#1B2634] shadow-[0_1px_3px_rgba(27,38,52,0.08)] print:w-full print:max-w-[75mm] print:text-[9.5px]"
          >
            {/* Header */}
            <header className="border-b border-[#B9DCF2] pb-2 text-center">
              <div className="flex flex-col items-center gap-1">
                <CommercialLogo
                  logoUrl={shopSettings.logoUrl}
                  companyName={shopSettings.companyName}
                  compact
                />
                <h1 className="text-sm font-bold tracking-tight text-[#142230]">
                  {shopSettings.companyName}
                </h1>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#1B679D]">
                  {shopSettings.businessCategory ||
                    "Shirt Manufacturer & Wholesaler"}
                </p>
              </div>
              {sellerLocation && (
                <p className="mt-1 text-[10px] text-[#3B4D61]">
                  {sellerLocation}
                </p>
              )}
              <div className="mt-0.5 space-y-0.5 text-[10px] text-[#3B4D61]">
                {shopSettings.phone && <p>Mob: {shopSettings.phone}</p>}
                {shopSettings.email && <p>Email: {shopSettings.email}</p>}
                {shopSettings.gstin && (
                  <p className="font-mono font-semibold text-[#1B2634]">
                    GSTIN: {shopSettings.gstin}
                  </p>
                )}
              </div>
            </header>

            {/* Invoice Meta */}
            <section className="border-b border-dashed border-[#A8D5F0] py-2 text-[10px]">
              <p className="text-center text-[11px] font-bold uppercase tracking-wider text-[#142230]">
                {invoice.gstEnabled ? "TAX INVOICE" : "WHOLESALE BILL"}
              </p>
              <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
                <span className="text-[#52657A]">Invoice No:</span>
                <span className="text-right font-mono font-bold text-[#142230]">
                  {invoice.invoiceNumber}
                </span>
                <span className="text-[#52657A]">Date:</span>
                <span className="text-right font-medium">
                  {formatDate(invoice.invoiceDate)}
                </span>
                <span className="text-[#52657A]">Type / Mode:</span>
                <span className="text-right">
                  {invoice.gstEnabled ? "GST" : "Non-GST"} •{" "}
                  {invoice.paymentMode.replaceAll("_", " ")}
                </span>
                <span className="text-[#52657A]">Status:</span>
                <span className="text-right font-semibold">
                  {getPaymentStatusLabel(invoice)}
                </span>
              </div>
            </section>

            {/* Customer Info */}
            <section className="border-b border-dashed border-[#A8D5F0] py-2 text-[10px]">
              <p className="text-[9.5px] font-bold uppercase tracking-wide text-[#1B679D]">
                Customer (Retailer)
              </p>
              <p className="font-bold text-[#142230]">{invoice.customerName}</p>
              {invoice.customerOwnerName && (
                <p>Contact: {invoice.customerOwnerName}</p>
              )}
              {buyerLocationParts.length > 0 && (
                <p className="text-[#3B4D61]">
                  {buyerLocationParts.join(", ")}
                </p>
              )}
              {invoice.customerAddress && (
                <p className="text-[#3B4D61]">{invoice.customerAddress}</p>
              )}
              {!isPublicView && invoice.customerPhone && (
                <p>Mob: {invoice.customerPhone}</p>
              )}
              {invoice.customerGstin && (
                <p className="font-mono">GSTIN: {invoice.customerGstin}</p>
              )}
            </section>

            {/* Items */}
            <section className="border-b border-[#B9DCF2] py-2">
              <div className="mb-1.5 flex items-center justify-between border-b border-[#D6EAF8] pb-1 text-[9.5px] font-bold uppercase text-[#52657A]">
                <span>Item &amp; Size Details</span>
                <span>Amt</span>
              </div>

              <div className="divide-y divide-dashed divide-[#D6EAF8]">
                {printSetLines.map((line, idx) => {
                  const taxPaise =
                    line.cgstPaise + line.sgstPaise + line.igstPaise;
                  return (
                    <div
                      key={`th-set-${line.sizeSetId}-${idx}`}
                      className="vf-invoice-avoid-break py-1.5"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="font-bold text-[#142230]">
                          {idx + 1}. {line.category} — {line.productName} ({line.styleCode})
                        </p>
                        <span className="shrink-0 font-bold tabular-nums">
                          {formatPaiseINR(line.lineTotalPaise)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#3B4D61]">
                        {line.setName} •{" "}
                        <strong>
                          {line.setCount} {line.setCount === 1 ? "set" : "sets"}
                        </strong>
                      </p>
                      <p className="mt-0.5 font-mono text-[9.5px] text-[#1B2634]">
                        Sizes:{" "}
                        {line.variantBreakdown
                          .map((vb) => `${vb.size}:${vb.totalQty}`)
                          .join("  ")}{" "}
                        (Total = {line.totalPieces} shirts)
                      </p>
                      <div className="mt-0.5 flex flex-wrap justify-between text-[9.5px] text-[#52657A] tabular-nums">
                        <span>
                          Unit: {line.unitPriceCurrencyLabel}/pc • Set:{" "}
                          {formatPaiseINR(line.setRatePaise)}/set
                        </span>
                        {line.discountPaise > 0 && (
                          <span>Disc: -{formatPaiseINR(line.discountPaise)}</span>
                        )}
                        {invoice.gstEnabled && (
                          <span>
                            Tax ({line.gstRate}%): {formatPaiseINR(taxPaise)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {printLooseLines.map((line, idx) => {
                  const rowNo = printSetLines.length + idx + 1;
                  const taxPaise =
                    line.cgstPaise + line.sgstPaise + line.igstPaise;
                  return (
                    <div
                      key={`th-loose-${line.productVariantId}-${idx}`}
                      className="vf-invoice-avoid-break py-1.5"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="font-bold text-[#142230]">
                          {rowNo}. {line.category} — {line.productName} ({line.styleCode})
                        </p>
                        <span className="shrink-0 font-bold tabular-nums">
                          {formatPaiseINR(line.lineTotalPaise)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#3B4D61]">
                        Loose Size: <strong>{line.size}</strong> •{" "}
                        {line.quantity} pcs
                      </p>
                      <div className="mt-0.5 flex flex-wrap justify-between text-[9.5px] text-[#52657A] tabular-nums">
                        <span>
                          Unit: {formatPaiseINR(line.ratePerPiecePaise)}/pc
                        </span>
                        {line.discountPaise > 0 && (
                          <span>Disc: -{formatPaiseINR(line.discountPaise)}</span>
                        )}
                        {invoice.gstEnabled && (
                          <span>
                            Tax ({line.gstRate}%): {formatPaiseINR(taxPaise)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-1.5 border-t border-[#D6EAF8] pt-1 text-[10px] font-semibold text-[#142230]">
                Dispatch Total:{" "}
                {invoice.totalSetCount > 0
                  ? `${invoice.totalSetCount} set(s), `
                  : ""}
                {invoice.totalPieces} shirts
              </div>
            </section>

            {/* Totals */}
            <section className="vf-invoice-avoid-break border-b border-[#B9DCF2] py-2 text-[10px] tabular-nums">
              <div className="space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-[#52657A]">
                    {invoice.gstEnabled && invoice.taxMode === "INCLUSIVE"
                      ? "Subtotal (Incl. GST):"
                      : "Subtotal:"}
                  </span>
                  <span>{formatPaiseINR(invoice.grossAmountPaise)}</span>
                </div>
                {invoice.discountPaise > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#52657A]">
                      {invoice.gstEnabled && invoice.taxMode === "INCLUSIVE"
                        ? "Discount (Incl. GST):"
                        : "Discount:"}
                    </span>
                    <span>-{formatPaiseINR(invoice.discountPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#52657A]">Taxable Value:</span>
                  <span>{formatPaiseINR(invoice.subtotalTaxablePaise)}</span>
                </div>
                {invoice.gstEnabled &&
                  (invoice.isInterState ? (
                    <div className="flex justify-between">
                      <span className="text-[#52657A]">IGST:</span>
                      <span>{formatPaiseINR(invoice.igstPaise)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span className="text-[#52657A]">CGST:</span>
                        <span>{formatPaiseINR(invoice.cgstPaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#52657A]">SGST:</span>
                        <span>{formatPaiseINR(invoice.sgstPaise)}</span>
                      </div>
                    </>
                  ))}
                {invoice.roundOffPaise !== 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#52657A]">Round-off:</span>
                    <span>
                      {invoice.roundOffPaise > 0 ? "+" : ""}
                      {formatPaiseINR(invoice.roundOffPaise)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#B9DCF2] pt-1 text-xs font-bold text-[#142230]">
                  <span>Grand Total:</span>
                  <span>{formatPaiseINR(invoice.grandTotalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52657A]">Amount Received:</span>
                  <span className="font-semibold">
                    {formatPaiseINR(invoice.paidAmountPaise)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-dashed border-[#D6EAF8] pt-1 font-bold">
                  <span>Outstanding:</span>
                  <span>{formatPaiseINR(invoice.balanceDuePaise)}</span>
                </div>
              </div>
              <p className="mt-1.5 border-t border-dashed border-[#D6EAF8] pt-1 text-[9.5px] leading-snug text-[#3B4D61]">
                <strong>In Words:</strong> {amountWords}
              </p>
            </section>

            {/* Footer */}
            <footer className="vf-invoice-avoid-break pt-2 text-[9px] leading-snug text-[#52657A]">
              {(shopSettings.upiId ||
                shopSettings.bankName ||
                invoice.paymentReceiptNumber) && (
                <div className="mb-1.5">
                  <p className="font-bold text-[#142230]">Payment Details:</p>
                  {invoice.paymentReceiptNumber && (
                    <p>Receipt: {invoice.paymentReceiptNumber}</p>
                  )}
                  {shopSettings.upiId && <p>UPI: {shopSettings.upiId}</p>}
                  {shopSettings.bankName && (
                    <p>
                      {shopSettings.bankName}{" "}
                      {shopSettings.bankAccountNo
                        ? `A/C ${shopSettings.bankAccountNo}`
                        : ""}{" "}
                      {shopSettings.bankIfsc
                        ? `IFSC ${shopSettings.bankIfsc}`
                        : ""}
                    </p>
                  )}
                </div>
              )}
              {termsText && (
                <p className="mb-1">
                  <strong>Terms:</strong> {termsText}
                </p>
              )}
              {returnPolicyText && (
                <p className="mb-1.5">
                  <strong>Return Policy:</strong> {returnPolicyText}
                </p>
              )}
              <div className="mt-2 flex items-end justify-between border-t border-dashed border-[#D6EAF8] pt-1.5">
                <span>By: {invoice.createdByName}</span>
                <span className="font-semibold text-[#142230]">
                  Auth. Signatory
                </span>
              </div>
              <p className="mt-2 text-center text-[9.5px] font-semibold text-[#1B679D]">
                Thank you for your wholesale business!
              </p>
            </footer>
          </article>
        ) : (
          /* --------------------------------------------------------------- */
          /* FORMAT 1 (DEFAULT): A5 PORTRAIT & FORMAT 2: A4 PORTRAIT         */
          /* --------------------------------------------------------------- */
          <article
            ref={invoiceArticleRef}
            aria-label={`Wholesale invoice ${invoice.invoiceNumber} (${printFormat})`}
            data-print-format={printFormat}
            className={`print-container mx-auto rounded-lg border border-[#D6EAF8] bg-white text-[#1B2634] shadow-[0_1px_3px_rgba(27,38,52,0.06)] print:w-full print:max-w-none ${
              isA5
                ? "w-[560px] max-w-none p-4 text-[10px] leading-[1.35] sm:w-full sm:max-w-[148mm] sm:p-5 print:text-[9.2px] print:leading-[1.3]"
                : "w-[740px] max-w-none p-5 text-xs leading-[1.4] sm:w-full sm:max-w-[210mm] sm:p-7 print:text-[10.5px] print:leading-[1.38]"
            }`}
          >
            {/* ============================================================= */}
            {/* SECTION 1: COMMERCIAL LETTERHEAD & INVOICE INFORMATION        */}
            {/* ============================================================= */}
            <header
              className={`flex items-start justify-between gap-4 border-b-2 border-[#A8D5F0] ${
                isA5 ? "pb-2.5" : "pb-3.5"
              }`}
            >
              {/* Business Details */}
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <CommercialLogo
                  logoUrl={shopSettings.logoUrl}
                  companyName={shopSettings.companyName}
                  compact={isA5}
                />
                <div className="min-w-0 space-y-0.5">
                  <h1
                    className={`font-bold tracking-tight text-[#142230] ${
                      isA5 ? "text-[14px] leading-tight" : "text-[17px] leading-tight"
                    }`}
                  >
                    {shopSettings.companyName}
                  </h1>
                  <p
                    className={`font-semibold uppercase tracking-wide text-[#1B679D] ${
                      isA5 ? "text-[9px]" : "text-[10px]"
                    }`}
                  >
                    {shopSettings.businessCategory ||
                      "Shirt Manufacturer & Wholesaler"}
                  </p>
                  {shopSettings.tagline && (
                    <p
                      className={`text-[#52657A] ${
                        isA5 ? "text-[8.5px]" : "text-[10px]"
                      }`}
                    >
                      {shopSettings.tagline}
                    </p>
                  )}
                  {sellerLocation && (
                    <p
                      className={`text-[#243447] ${
                        isA5 ? "text-[9px]" : "text-[10.5px]"
                      }`}
                    >
                      {sellerLocation}
                    </p>
                  )}
                  <div
                    className={`flex flex-wrap gap-x-3 gap-y-0.5 text-[#3B4D61] ${
                      isA5 ? "text-[8.5px]" : "text-[10px]"
                    }`}
                  >
                    {shopSettings.phone && (
                      <span>
                        Mobile:{" "}
                        <strong className="text-[#142230]">
                          {shopSettings.phone}
                        </strong>
                      </span>
                    )}
                    {shopSettings.email && (
                      <span>
                        Email:{" "}
                        <strong className="text-[#142230]">
                          {shopSettings.email}
                        </strong>
                      </span>
                    )}
                    {shopSettings.gstin && (
                      <span className="font-mono">
                        GSTIN:{" "}
                        <strong className="text-[#142230]">
                          {shopSettings.gstin}
                        </strong>
                      </span>
                    )}
                    {shopSettings.ownerName && (
                      <span>
                        Prop.:{" "}
                        <strong className="text-[#142230]">
                          {shopSettings.ownerName}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Invoice Information Box */}
              <div
                className={`shrink-0 rounded border border-[#B9DCF2] bg-[#F8FCFF] ${
                  isA5 ? "w-[41%] p-2 text-[8.8px]" : "w-[36%] p-2.5 text-[10px]"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-1 border-b border-[#D6EAF8] pb-1">
                  <span
                    className={`font-bold uppercase tracking-wider text-[#142230] ${
                      isA5 ? "text-[9.5px]" : "text-[11px]"
                    }`}
                  >
                    {invoice.gstEnabled ? "TAX INVOICE" : "WHOLESALE BILL"}
                  </span>
                  <StatusBadge
                    status={
                      invoice.status === "CANCELLED"
                        ? "CANCELLED"
                        : invoice.paymentStatus
                    }
                    className="px-1.5 py-0 text-[8.5px]"
                  />
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                  <dt className="text-[#52657A]">Invoice No:</dt>
                  <dd className="text-right font-mono font-bold text-[#1B679D]">
                    {invoice.invoiceNumber}
                  </dd>
                  <dt className="text-[#52657A]">Invoice Date:</dt>
                  <dd className="text-right font-semibold text-[#142230]">
                    {formatDate(invoice.invoiceDate)}
                  </dd>
                  {invoice.dueDate && (
                    <>
                      <dt className="text-[#52657A]">Due Date:</dt>
                      <dd className="text-right font-medium text-[#142230]">
                        {formatDate(invoice.dueDate)}
                      </dd>
                    </>
                  )}
                  <dt className="text-[#52657A]">Invoice Type:</dt>
                  <dd className="text-right font-medium text-[#142230]">
                    {invoice.gstEnabled
                      ? invoice.isInterState
                        ? "Tax (IGST)"
                        : "Tax (CGST+SGST)"
                      : "Non-GST Bill"}
                  </dd>
                  <dt className="text-[#52657A]">Payment Status:</dt>
                  <dd className="text-right font-semibold text-[#142230]">
                    {getPaymentStatusLabel(invoice)}
                  </dd>
                </dl>
              </div>
            </header>

            {/* ============================================================= */}
            {/* SECTION 2: CUSTOMER INFORMATION & DISPATCH SUMMARY            */}
            {/* ============================================================= */}
            <section
              className={`vf-invoice-avoid-break grid grid-cols-12 gap-2.5 border-b border-[#D6EAF8] ${
                isA5 ? "py-2 text-[8.8px]" : "py-3 text-[10.5px]"
              }`}
            >
              {/* Retailer Customer Info */}
              <div className="col-span-7 rounded border border-[#D6EAF8] bg-white p-2">
                <p
                  className={`font-bold uppercase tracking-wider text-[#1B679D] ${
                    isA5 ? "text-[8px]" : "text-[9px]"
                  }`}
                >
                  Billed To (Retail Customer)
                </p>
                <p
                  className={`mt-0.5 font-bold text-[#142230] ${
                    isA5 ? "text-[10.5px]" : "text-[12.5px]"
                  }`}
                >
                  {invoice.customerName}
                  {invoice.customerCode && (
                    <span className="ml-1.5 font-mono text-[8.5px] font-medium text-[#52657A]">
                      [{invoice.customerCode}]
                    </span>
                  )}
                </p>
                {invoice.customerOwnerName && (
                  <p className="text-[#243447]">
                    Contact Person:{" "}
                    <strong className="text-[#142230]">
                      {invoice.customerOwnerName}
                    </strong>
                  </p>
                )}
                {buyerLocationParts.length > 0 && (
                  <p className="text-[#3B4D61]">
                    {buyerLocationParts.join(" • ")}
                  </p>
                )}
                {invoice.customerAddress && (
                  <p className="text-[#3B4D61]">
                    Address: {invoice.customerAddress}
                  </p>
                )}
                <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[#142230]">
                  {!isPublicView && invoice.customerPhone && (
                    <span>
                      Mobile: <strong>{invoice.customerPhone}</strong>
                    </span>
                  )}
                  {invoice.customerGstin && (
                    <span className="font-mono">
                      GSTIN: <strong>{invoice.customerGstin}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* Dispatch & Tax Info */}
              <div className="col-span-5 rounded border border-[#D6EAF8] bg-[#F8FCFF] p-2">
                <p
                  className={`font-bold uppercase tracking-wider text-[#1B679D] ${
                    isA5 ? "text-[8px]" : "text-[9px]"
                  }`}
                >
                  Billing &amp; Dispatch Details
                </p>
                <div className="mt-1 space-y-0.5 text-[#243447]">
                  <p>
                    Supply:{" "}
                    <strong className="text-[#142230]">
                      {getInvoiceTypeLabel(invoice)}
                    </strong>
                  </p>
                  {invoice.gstEnabled && (
                    <p>
                      Pricing:{" "}
                      <strong className="text-[#142230]">
                        {invoice.taxMode === "INCLUSIVE"
                          ? "GST Inclusive"
                          : "GST Exclusive"}
                      </strong>
                    </p>
                  )}
                  <p>
                    Payment Mode:{" "}
                    <strong className="text-[#142230]">
                      {invoice.paymentMode.replaceAll("_", " ")}
                    </strong>
                    {invoice.paymentReferenceNo
                      ? ` (${invoice.paymentReferenceNo})`
                      : ""}
                  </p>
                  <p>
                    Total Consignment:{" "}
                    <strong className="text-[#142230]">
                      {invoice.totalSetCount > 0
                        ? `${invoice.totalSetCount} set(s) • `
                        : ""}
                      {invoice.totalPieces} shirt pcs
                    </strong>
                  </p>
                </div>
              </div>
            </section>

            {/* ============================================================= */}
            {/* SECTION 3: 11-COLUMN COMMERCIAL ITEM DETAILS TABLE            */}
            {/* Fits cleanly within A5 (134mm) & A4 (190mm) with 0 cut-off    */}
            {/* ============================================================= */}
            <section className={isA5 ? "mt-2" : "mt-3"}>
              <div className="overflow-hidden rounded border border-[#B9DCF2]">
                <table
                  className={`vf-invoice-table w-full table-fixed border-collapse text-left ${
                    isA5
                      ? "text-[7.8px] leading-[1.25] print:text-[7.4px]"
                      : "text-[9.5px] leading-[1.3] print:text-[9px]"
                  }`}
                >
                  <colgroup>
                    <col style={{ width: "4.5%" }} />
                    <col style={{ width: "13.5%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "22%" }} />
                    <col style={{ width: "5%" }} />
                    <col style={{ width: "5%" }} />
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "7%" }} />
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "10%" }} />
                  </colgroup>
                  <thead>
                    <tr
                      className={`border-b border-[#A8D5F0] bg-[#EDF6FC] font-bold text-[#142230] ${
                        isA5 ? "text-[7.3px]" : "text-[9px]"
                      }`}
                    >
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-center">
                        Sr. No.
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1.5 py-1.5">
                        Product Name
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5">
                        Style Code
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5">
                        Category
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1.5 py-1.5">
                        Size Details
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-right">
                        Set Qty
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-right">
                        Total Pcs
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-right">
                        Unit / Set Rate
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-right">
                        Disc.
                      </th>
                      <th className="border-r border-[#D6EAF8] px-1 py-1.5 text-right">
                        Tax
                      </th>
                      <th className="px-1.5 py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6EAF8]">
                    {printSetLines.map((line, idx) => {
                      const taxPaise =
                        line.cgstPaise + line.sgstPaise + line.igstPaise;
                      return (
                        <tr
                          key={`inv-set-${line.sizeSetId}-${idx}`}
                          className="align-top"
                        >
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-center font-medium tabular-nums text-[#52657A]">
                            {idx + 1}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1.5 py-1.5 break-words">
                            <p className="font-semibold text-[#142230]">
                              {line.productName}
                            </p>
                            {line.hsnCode && (
                              <p className="text-[7px] text-[#52657A]">
                                HSN: {line.hsnCode}
                              </p>
                            )}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 font-mono break-words text-[#243447]">
                            {line.styleCode}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 break-words font-medium text-[#142230]">
                            {line.category}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1.5 py-1.5">
                            <p className="font-semibold text-[#1B679D]">
                              {line.productName} — {line.setCount}{" "}
                              {line.setCount === 1 ? "set" : "sets"}
                            </p>
                            <p className="text-[#52657A]">
                              Set: {line.setName}
                            </p>
                            <div className="mt-0.5">
                              <span className="font-medium text-[#3B4D61]">
                                Size breakdown:
                              </span>
                              <div className="mt-0.5 flex flex-wrap gap-x-1.5 gap-y-0.5 font-mono font-semibold text-[#142230]">
                                {line.variantBreakdown.map((vb) => (
                                  <span
                                    key={`${vb.productVariantId}-${vb.size}`}
                                    className="rounded border border-[#D6EAF8] bg-[#F8FCFF] px-1 py-0"
                                  >
                                    {vb.size}: {vb.totalQty}
                                  </span>
                                ))}
                              </div>
                              <p className="mt-0.5 font-semibold text-[#142230]">
                                Total = {line.totalPieces} shirts
                              </p>
                            </div>
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right font-medium tabular-nums text-[#142230]">
                            {line.setCount}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right font-semibold tabular-nums text-[#142230]">
                            {line.totalPieces}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#243447]">
                            <span className="font-semibold">
                              {formatPaiseINR(line.setRatePaise)}
                            </span>
                            <span className="block text-[6.8px] text-[#52657A]">
                              /set
                            </span>
                            <span className="block text-[6.8px] text-[#1B679D]">
                              {line.unitPriceCurrencyLabel}/pc
                            </span>
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#52657A]">
                            {line.discountPaise > 0
                              ? `-${formatPaiseINR(line.discountPaise)}`
                              : "—"}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#3B4D61]">
                            <span>{formatPaiseINR(taxPaise)}</span>
                            <span className="block text-[6.8px] text-[#52657A]">
                              ({line.gstRate}%)
                            </span>
                          </td>
                          <td className="px-1.5 py-1.5 text-right font-bold tabular-nums text-[#142230]">
                            {formatPaiseINR(line.lineTotalPaise)}
                          </td>
                        </tr>
                      );
                    })}

                    {printLooseLines.map((line, idx) => {
                      const rowNo = printSetLines.length + idx + 1;
                      const taxPaise =
                        line.cgstPaise + line.sgstPaise + line.igstPaise;
                      return (
                        <tr
                          key={`inv-loose-${line.productVariantId}-${idx}`}
                          className="align-top"
                        >
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-center font-medium tabular-nums text-[#52657A]">
                            {rowNo}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1.5 py-1.5 break-words">
                            <p className="font-semibold text-[#142230]">
                              {line.productName}
                            </p>
                            {line.hsnCode && (
                              <p className="text-[7px] text-[#52657A]">
                                HSN: {line.hsnCode}
                              </p>
                            )}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 font-mono break-words text-[#243447]">
                            {line.styleCode}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 break-words font-medium text-[#142230]">
                            {line.category}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1.5 py-1.5">
                            <p className="font-semibold text-[#142230]">
                              Loose Size:{" "}
                              <span className="rounded border border-[#D6EAF8] bg-[#F8FCFF] px-1 font-mono">
                                {line.size}: {line.quantity}
                              </span>
                            </p>
                            <p className="font-semibold text-[#142230]">
                              Total = {line.quantity}{" "}
                              {line.quantity === 1 ? "shirt" : "shirts"}
                            </p>
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right text-[#52657A]">
                            Loose
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right font-semibold tabular-nums text-[#142230]">
                            {line.quantity}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#243447]">
                            <span>
                              {formatPaiseINR(line.ratePerPiecePaise)}
                            </span>
                            <span className="block text-[6.8px] text-[#52657A]">
                              /pc
                            </span>
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#52657A]">
                            {line.discountPaise > 0
                              ? `-${formatPaiseINR(line.discountPaise)}`
                              : "—"}
                          </td>
                          <td className="border-r border-[#E4ECF2] px-1 py-1.5 text-right tabular-nums text-[#3B4D61]">
                            <span>{formatPaiseINR(taxPaise)}</span>
                            <span className="block text-[6.8px] text-[#52657A]">
                              ({line.gstRate}%)
                            </span>
                          </td>
                          <td className="px-1.5 py-1.5 text-right font-bold tabular-nums text-[#142230]">
                            {formatPaiseINR(line.lineTotalPaise)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[#A8D5F0] bg-[#F8FCFF] font-bold text-[#142230]">
                      <td colSpan={5} className="border-r border-[#D6EAF8] px-2 py-1.5">
                        Total Summary
                      </td>
                      <td className="border-r border-[#D6EAF8] px-1 py-1.5 text-right tabular-nums">
                        {invoice.totalSetCount > 0 ? invoice.totalSetCount : "—"}
                      </td>
                      <td className="border-r border-[#D6EAF8] px-1 py-1.5 text-right tabular-nums">
                        {invoice.totalPieces}
                      </td>
                      <td colSpan={3} className="border-r border-[#D6EAF8] px-1.5 py-1.5 text-right text-[#52657A]">
                        Taxable: {formatPaiseINR(invoice.subtotalTaxablePaise)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right tabular-nums">
                        {formatPaiseINR(invoice.grandTotalPaise)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* ============================================================= */}
            {/* SECTION 4: AMOUNT IN WORDS, PAYMENT INFO & BILL TOTALS        */}
            {/* ============================================================= */}
            <section
              className={`vf-invoice-avoid-break grid grid-cols-12 gap-3 ${
                isA5 ? "mt-2.5 text-[8.8px]" : "mt-3.5 text-[10.5px]"
              }`}
            >
              {/* Left: Amount in Words + Payment / Bank Info + Remarks */}
              <div className="col-span-7 flex flex-col justify-between gap-2">
                <div className="rounded border border-[#B9DCF2] bg-[#F8FCFF] p-2">
                  <p
                    className={`font-bold uppercase tracking-wide text-[#1B679D] ${
                      isA5 ? "text-[7.8px]" : "text-[9px]"
                    }`}
                  >
                    Amount in Words (INR)
                  </p>
                  <p className="mt-0.5 font-semibold text-[#142230]">
                    {amountWords}
                  </p>
                </div>

                <div className="rounded border border-[#D6EAF8] bg-white p-2">
                  <p
                    className={`font-bold uppercase tracking-wide text-[#1B679D] ${
                      isA5 ? "text-[7.8px]" : "text-[9px]"
                    }`}
                  >
                    Payment &amp; Bank Details
                  </p>
                  <div className="mt-0.5 space-y-0.5 text-[#243447]">
                    <p>
                      Mode:{" "}
                      <strong className="text-[#142230]">
                        {invoice.paymentMode.replaceAll("_", " ")}
                      </strong>
                      {invoice.paymentReferenceNo
                        ? ` • Ref: ${invoice.paymentReferenceNo}`
                        : ""}
                      {invoice.paymentReceiptNumber
                        ? ` • Receipt: ${invoice.paymentReceiptNumber}`
                        : ""}
                    </p>
                    {shopSettings.upiId && (
                      <p>
                        Business UPI:{" "}
                        <strong className="font-mono text-[#142230]">
                          {shopSettings.upiId}
                        </strong>
                        {shopSettings.upiName
                          ? ` (${shopSettings.upiName})`
                          : ""}
                      </p>
                    )}
                    {shopSettings.invoiceShowBankDetails !== false &&
                      shopSettings.bankName && (
                        <p>
                          Bank: <strong>{shopSettings.bankName}</strong>
                          {shopSettings.bankAccountNo
                            ? ` • A/C: ${shopSettings.bankAccountNo}`
                            : ""}
                          {shopSettings.bankIfsc
                            ? ` • IFSC: ${shopSettings.bankIfsc}`
                            : ""}
                        </p>
                      )}
                  </div>
                </div>

                {invoice.notes && (
                  <p className="rounded border border-[#E4ECF2] px-2 py-1 text-[#243447]">
                    <strong className="text-[#142230]">Remarks:</strong>{" "}
                    {invoice.notes}
                  </p>
                )}
              </div>

              {/* Right: Commercial Financial Summary */}
              <div className="col-span-5 rounded border border-[#B9DCF2] bg-[#F8FCFF] p-2.5 tabular-nums">
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#52657A]">
                      {invoice.gstEnabled && invoice.taxMode === "INCLUSIVE"
                        ? "Subtotal (Gross, Incl. GST)"
                        : "Subtotal (Gross)"}
                    </span>
                    <span className="font-medium text-[#142230]">
                      {formatPaiseINR(invoice.grossAmountPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#52657A]">
                      {invoice.gstEnabled && invoice.taxMode === "INCLUSIVE"
                        ? "Discount (Incl. GST)"
                        : "Discount"}
                    </span>
                    <span
                      className={
                        invoice.discountPaise > 0
                          ? "font-medium text-[#166E4F]"
                          : "text-[#52657A]"
                      }
                    >
                      {invoice.discountPaise > 0
                        ? `-${formatPaiseINR(invoice.discountPaise)}`
                        : formatPaiseINR(0)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#D6EAF8] pt-1">
                    <span className="font-medium text-[#3B4D61]">
                      Taxable Amount
                    </span>
                    <span className="font-semibold text-[#142230]">
                      {formatPaiseINR(invoice.subtotalTaxablePaise)}
                    </span>
                  </div>

                  {invoice.gstEnabled ? (
                    invoice.isInterState ? (
                      <div className="flex justify-between">
                        <span className="text-[#52657A]">IGST</span>
                        <span className="font-medium text-[#142230]">
                          {formatPaiseINR(invoice.igstPaise)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span className="text-[#52657A]">CGST</span>
                          <span className="font-medium text-[#142230]">
                            {formatPaiseINR(invoice.cgstPaise)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#52657A]">SGST</span>
                          <span className="font-medium text-[#142230]">
                            {formatPaiseINR(invoice.sgstPaise)}
                          </span>
                        </div>
                      </>
                    )
                  ) : (
                    <div className="flex justify-between">
                      <span className="text-[#52657A]">GST</span>
                      <span className="text-[#52657A]">Not Applicable</span>
                    </div>
                  )}

                  {invoice.roundOffPaise !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#52657A]">Round-off</span>
                      <span className="text-[#243447]">
                        {invoice.roundOffPaise > 0 ? "+" : ""}
                        {formatPaiseINR(invoice.roundOffPaise)}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex justify-between border-t-2 border-[#A8D5F0] pt-1.5 font-bold text-[#142230] ${
                      isA5 ? "text-[11px]" : "text-[13px]"
                    }`}
                  >
                    <span>Grand Total</span>
                    <span>{formatPaiseINR(invoice.grandTotalPaise)}</span>
                  </div>

                  <div className="flex justify-between border-t border-[#D6EAF8] pt-1">
                    <span className="text-[#52657A]">Amount Received</span>
                    <span className="font-semibold text-[#166E4F]">
                      {formatPaiseINR(invoice.paidAmountPaise)}
                    </span>
                  </div>

                  <div className="flex justify-between font-bold">
                    <span className="text-[#142230]">Outstanding Amount</span>
                    <span
                      className={
                        invoice.balanceDuePaise > 0
                          ? "text-[#9C5700]"
                          : "text-[#166E4F]"
                      }
                    >
                      {formatPaiseINR(invoice.balanceDuePaise)}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* ============================================================= */}
            {/* SECTION 5: TERMS, RETURN POLICY, SIGNATURE & THANK-YOU        */}
            {/* ============================================================= */}
            <footer
              className={`vf-invoice-avoid-break border-t border-[#A8D5F0] ${
                isA5 ? "mt-2.5 pt-2 text-[8px]" : "mt-3.5 pt-2.5 text-[9.5px]"
              }`}
            >
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-6 space-y-1 text-[#52657A]">
                  {termsText && (
                    <div>
                      <p className="font-bold text-[#142230]">
                        Terms &amp; Conditions
                      </p>
                      <p className="whitespace-pre-line leading-snug">
                        {termsText}
                      </p>
                    </div>
                  )}
                </div>
                <div className="col-span-6 space-y-1 text-[#52657A]">
                  {returnPolicyText && (
                    <div>
                      <p className="font-bold text-[#142230]">Return Policy</p>
                      <p className="whitespace-pre-line leading-snug">
                        {returnPolicyText}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div
                className={`flex items-end justify-between gap-3 border-t border-[#D6EAF8] ${
                  isA5 ? "mt-2 pt-2" : "mt-3 pt-2.5"
                }`}
              >
                <div className="text-[#52657A]">
                  <p>Prepared by: {invoice.createdByName}</p>
                </div>

                <p className="text-center font-semibold text-[#1B679D]">
                  Thank you for your wholesale business with{" "}
                  {shopSettings.companyName}!
                </p>

                <div className="text-right">
                  <div className="mb-3 h-4" />
                  <p className="border-t border-[#B9DCF2] pt-0.5 font-semibold text-[#142230]">
                    For {shopSettings.companyName} — Authorized Signatory
                  </p>
                </div>
              </div>
            </footer>
          </article>
        )}
      </div>
    </div>
  );
}
