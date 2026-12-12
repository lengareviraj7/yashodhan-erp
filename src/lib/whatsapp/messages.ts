import { formatDate, formatPaiseINR } from "@/lib/format";

export const DEFAULT_WHATSAPP_INVOICE_TEMPLATE = `Namaste {customerName},
Thank you for your order with {companyName}!
Invoice: {invoiceNo}
Date: {date}
Bill Total: {amount}
Balance Due: {due}
View Bill: {billLink}`;

export const DEFAULT_WHATSAPP_REMINDER_TEMPLATE = `Namaste {customerName},
Friendly payment reminder from {companyName}.
Total Outstanding: {amount}
{invoiceList}
{upiId}
{bankDetails}
Thank you!`;

export const WHATSAPP_TEMPLATE_PLACEHOLDERS = [
  "{customerName}",
  "{invoiceNo}",
  "{date}",
  "{amount}",
  "{due}",
  "{invoiceList}",
  "{upiId}",
  "{bankDetails}",
  "{billLink}",
  "{companyName}",
] as const;

export interface WhatsAppShopPaymentInfo {
  companyName: string;
  upiId?: string;
  upiName?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
}

/** Replace `{key}` template tokens cleanly while collapsing empty optional lines. */
export function renderWhatsAppTemplate(
  template: string,
  vars: Record<string, string>
): string {
  const replaced = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match;
  });

  return replaced
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function formatShopPaymentVariables(shop: WhatsAppShopPaymentInfo): {
  upiIdLine: string;
  bankDetailsLine: string;
} {
  const cleanUpi = (shop.upiId ?? "").trim();
  const upiIdLine = cleanUpi
    ? `UPI ID: ${cleanUpi}${shop.upiName?.trim() ? ` (${shop.upiName.trim()})` : ""}`
    : "";

  const bankParts = [
    shop.bankName?.trim() ? `Bank: ${shop.bankName.trim()}` : "",
    shop.bankAccountNo?.trim() ? `A/c: ${shop.bankAccountNo.trim()}` : "",
    shop.bankIfsc?.trim() ? `IFSC: ${shop.bankIfsc.trim()}` : "",
  ].filter(Boolean);

  return {
    upiIdLine,
    bankDetailsLine: bankParts.join(" | "),
  };
}

export interface InvoiceMessageInput {
  template?: string;
  customerName: string;
  invoiceNo: string;
  invoiceDate: string | Date;
  grandTotalPaise: number;
  balanceDuePaise: number;
  billLink: string;
  companyName: string;
  upiId?: string;
  upiName?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
}

export function buildInvoiceWhatsAppMessage(input: InvoiceMessageInput): string {
  const template =
    input.template?.trim() || DEFAULT_WHATSAPP_INVOICE_TEMPLATE;
  const payment = formatShopPaymentVariables({
    companyName: input.companyName,
    upiId: input.upiId,
    upiName: input.upiName,
    bankName: input.bankName,
    bankAccountNo: input.bankAccountNo,
    bankIfsc: input.bankIfsc,
  });

  return renderWhatsAppTemplate(template, {
    customerName: input.customerName.trim() || "Customer",
    invoiceNo: input.invoiceNo,
    date: formatDate(input.invoiceDate),
    amount: formatPaiseINR(input.grandTotalPaise),
    due: formatPaiseINR(input.balanceDuePaise),
    billLink: input.billLink,
    companyName: input.companyName.trim() || "Yashodhan Garments",
    invoiceList: "",
    upiId: payment.upiIdLine,
    bankDetails: payment.bankDetailsLine,
  });
}

export interface ReminderInvoiceLine {
  invoiceNumber: string;
  balanceDuePaise: number;
  dueDate?: string | Date | null;
}

export interface ReminderMessageInput {
  template?: string;
  customerName: string;
  totalOutstandingPaise: number;
  unpaidInvoices: ReminderInvoiceLine[];
  shop: WhatsAppShopPaymentInfo;
}

export function buildReminderWhatsAppMessage(input: ReminderMessageInput): string {
  const template =
    input.template?.trim() || DEFAULT_WHATSAPP_REMINDER_TEMPLATE;
  const payment = formatShopPaymentVariables(input.shop);

  const invoiceList =
    input.unpaidInvoices.length > 0
      ? [
          "Pending Bills:",
          ...input.unpaidInvoices.map(
            (inv) =>
              `• ${inv.invoiceNumber}: ${formatPaiseINR(inv.balanceDuePaise)}${
                inv.dueDate ? ` (Due ${formatDate(inv.dueDate)})` : ""
              }`
          ),
        ].join("\n")
      : "";

  const totalFormatted = formatPaiseINR(Math.max(0, input.totalOutstandingPaise));
  return renderWhatsAppTemplate(template, {
    customerName: input.customerName.trim() || "Customer",
    invoiceNo: input.unpaidInvoices.map((i) => i.invoiceNumber).join(", "),
    date: formatDate(new Date()),
    amount: totalFormatted,
    due: totalFormatted,
    invoiceList,
    upiId: payment.upiIdLine,
    bankDetails: payment.bankDetailsLine,
    billLink: "",
    companyName: input.shop.companyName.trim() || "Yashodhan Garments",
  });
}
