"use client";

import React, { useState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  buildWaMeUrl,
  normalizeIndianWhatsAppPhone,
} from "@/lib/whatsapp/phone";
import {
  buildInvoiceWhatsAppMessage,
  buildReminderWhatsAppMessage,
  type ReminderInvoiceLine,
} from "@/lib/whatsapp/messages";
import { isPublicTokenActive } from "@/lib/whatsapp/tokens";
import type { BillingShopHeaderDTO } from "@/services/billing.service";

interface BaseProps {
  customerId: string;
  customerName: string;
  customerPhone?: string | null;
  shopSettings: Pick<
    BillingShopHeaderDTO,
    | "companyName"
    | "upiId"
    | "upiName"
    | "bankName"
    | "bankAccountNo"
    | "bankIfsc"
    | "whatsappSettings"
  >;
  source?: string;
  size?: "sm" | "default";
  variant?: "default" | "outline" | "secondary" | "ghost";
  className?: string;
  label?: string;
  showDisabledReason?: boolean;
  onLinkGenerated?: (linkState: {
    publicToken: string;
    publicTokenExpiresAt: string;
  }) => void;
}

export type SendWhatsAppButtonProps =
  | (BaseProps & {
      mode: "invoice";
      invoice: {
        _id: string;
        invoiceNumber: string;
        invoiceDate: string;
        grandTotalPaise: number;
        balanceDuePaise: number;
        status: string;
        publicToken?: string;
        publicTokenExpiresAt?: string | null;
        publicTokenRevokedAt?: string | null;
      };
    })
  | (BaseProps & {
      mode: "reminder";
      totalOutstandingPaise: number;
      unpaidInvoices: ReminderInvoiceLine[];
    });

export function SendWhatsAppButton(props: SendWhatsAppButtonProps) {
  const {
    customerId,
    customerName,
    customerPhone,
    shopSettings,
    source = "UI",
    size = "sm",
    variant = "outline",
    className,
    label,
    showDisabledReason = true,
    onLinkGenerated,
  } = props;

  const { toast } = useToast();
  const [preparing, setPreparing] = useState(false);

  const normalizedPhone = normalizeIndianWhatsAppPhone(customerPhone);
  const isCancelledInvoice =
    props.mode === "invoice" && props.invoice.status === "CANCELLED";

  const disabledReason = isCancelledInvoice
    ? "Cancelled invoices cannot be shared"
    : !normalizedPhone.valid
      ? normalizedPhone.reason || "Invalid mobile number"
      : null;

  function fireAuditLog(messageType: "INVOICE" | "REMINDER", invoiceId?: string, invoiceNumber?: string) {
    if (!normalizedPhone.e164) return;
    void fetch("/api/whatsapp/log-open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messageType,
        customerId,
        customerName,
        phone: normalizedPhone.e164,
        invoiceId,
        invoiceNumber,
        source,
      }),
    }).catch(() => {
      // Non-blocking audit log on UI click
    });
  }

  async function handleClick() {
    if (disabledReason || preparing || !normalizedPhone.waDigits) return;

    if (props.mode === "reminder") {
      const text = buildReminderWhatsAppMessage({
        template: shopSettings.whatsappSettings?.reminderTemplate,
        customerName,
        totalOutstandingPaise: props.totalOutstandingPaise,
        unpaidInvoices: props.unpaidInvoices,
        shop: {
          companyName: shopSettings.companyName,
          upiId: shopSettings.upiId,
          upiName: shopSettings.upiName,
          bankName: shopSettings.bankName,
          bankAccountNo: shopSettings.bankAccountNo,
          bankIfsc: shopSettings.bankIfsc,
        },
      });
      const waUrl = buildWaMeUrl(normalizedPhone.waDigits, text);
      const opened = window.open(waUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        toast({
          title: "Popup blocked",
          description: "Allow popups in your browser to open WhatsApp.",
          variant: "error",
        });
        return;
      }
      fireAuditLog("REMINDER");
      return;
    }

    const inv = props.invoice;
    const hasActiveToken = isPublicTokenActive(inv);

    if (hasActiveToken && inv.publicToken) {
      const billLink = `${window.location.origin}/i/${inv.publicToken}`;
      const text = buildInvoiceWhatsAppMessage({
        template: shopSettings.whatsappSettings?.invoiceTemplate,
        customerName,
        invoiceNo: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        grandTotalPaise: inv.grandTotalPaise,
        balanceDuePaise: inv.balanceDuePaise,
        billLink,
        companyName: shopSettings.companyName,
        upiId: shopSettings.upiId,
        upiName: shopSettings.upiName,
        bankName: shopSettings.bankName,
        bankAccountNo: shopSettings.bankAccountNo,
        bankIfsc: shopSettings.bankIfsc,
      });
      const waUrl = buildWaMeUrl(normalizedPhone.waDigits, text);
      const opened = window.open(waUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        toast({
          title: "Popup blocked",
          description: "Allow popups in your browser to open WhatsApp.",
          variant: "error",
        });
        return;
      }
      fireAuditLog("INVOICE", inv._id, inv.invoiceNumber);
      return;
    }

    // Open blank tab synchronously on user gesture so Safari/iOS does not block
    // the redirect after awaiting the lazy public-link creation API call.
    const preOpened = window.open("", "_blank");
    if (preOpened) {
      preOpened.opener = null;
    }

    setPreparing(true);
    try {
      const res = await fetch(`/api/billing/invoices/${inv._id}/public-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.publicToken) {
        preOpened?.close();
        toast({
          title: "Could not create bill link",
          description: data?.error || "Try again shortly.",
          variant: "error",
        });
        return;
      }

      onLinkGenerated?.({
        publicToken: data.publicToken,
        publicTokenExpiresAt: data.publicTokenExpiresAt,
      });

      const billLink = `${window.location.origin}/i/${data.publicToken}`;
      const text = buildInvoiceWhatsAppMessage({
        template: shopSettings.whatsappSettings?.invoiceTemplate,
        customerName,
        invoiceNo: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        grandTotalPaise: inv.grandTotalPaise,
        balanceDuePaise: inv.balanceDuePaise,
        billLink,
        companyName: shopSettings.companyName,
        upiId: shopSettings.upiId,
        upiName: shopSettings.upiName,
        bankName: shopSettings.bankName,
        bankAccountNo: shopSettings.bankAccountNo,
        bankIfsc: shopSettings.bankIfsc,
      });
      const waUrl = buildWaMeUrl(normalizedPhone.waDigits, text);

      if (preOpened) {
        preOpened.location.href = waUrl;
      } else {
        window.open(waUrl, "_blank", "noopener,noreferrer");
      }
      fireAuditLog("INVOICE", inv._id, inv.invoiceNumber);
    } catch {
      preOpened?.close();
      toast({
        title: "Network error",
        description: "Unable to open WhatsApp bill link.",
        variant: "error",
      });
    } finally {
      setPreparing(false);
    }
  }

  const buttonLabel =
    label ||
    (props.mode === "invoice" ? "Send on WhatsApp" : "Send on WhatsApp");

  return (
    <div className="inline-flex flex-col items-start gap-0.5">
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={Boolean(disabledReason) || preparing}
        title={disabledReason || buttonLabel}
        onClick={() => void handleClick()}
        className={
          className ||
          "border-[#BFE6D6] bg-[#ECF8F3] text-[#166E4F] hover:bg-[#DCF2E9] hover:text-[#11593F]"
        }
      >
        {preparing ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <MessageCircle className="h-4 w-4" />
        )}
        {preparing ? "Preparing..." : buttonLabel}
      </Button>
      {disabledReason && showDisabledReason && (
        <span className="text-[11px] font-medium text-[#A93532]">
          {disabledReason}
        </span>
      )}
    </div>
  );
}
