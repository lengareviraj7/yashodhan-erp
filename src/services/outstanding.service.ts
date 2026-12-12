import { dbConnect } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { SalesInvoice } from "@/models/SalesInvoice";
import { getShopSettings } from "@/models/ShopSettings";
import {
  serializeBillingShopHeader,
  type BillingShopHeaderDTO,
} from "@/services/billing.service";
import { normalizeIndianWhatsAppPhone } from "@/lib/whatsapp/phone";

export interface OutstandingInvoiceItemDTO {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  grandTotalPaise: number;
  paidAmountPaise: number;
  balanceDuePaise: number;
  daysOverdue: number;
}

export interface OutstandingCustomerRowDTO {
  customerId: string;
  customerCode: string;
  shopName: string;
  ownerName: string;
  phone: string;
  normalizedPhoneE164: string | null;
  phoneInvalidReason: string | null;
  village: string;
  city: string;
  district: string;
  paymentTermsDays: number;
  outstandingBalancePaise: number;
  maxDaysOverdue: number;
  unpaidInvoices: OutstandingInvoiceItemDTO[];
}

export interface OutstandingSummaryDTO {
  customersCount: number;
  totalOutstandingPaise: number;
  unpaidInvoicesCount: number;
  overdueCustomersCount: number;
  validWhatsAppCount: number;
}

export interface OutstandingOverviewDTO {
  accounts: OutstandingCustomerRowDTO[];
  summary: OutstandingSummaryDTO;
  shopSettings: BillingShopHeaderDTO;
}

function computeDaysOverdue(dueDate: Date | null, now: Date): number {
  if (!dueDate) return 0;
  const diffMs = now.getTime() - dueDate.getTime();
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

/**
 * Read-only overview of customers with outstanding balances and their open
 * unpaid/partial invoices. Does not alter ledger or invoice balances.
 */
export async function getOutstandingOverview(
  now: Date = new Date()
): Promise<OutstandingOverviewDTO> {
  await dbConnect();

  const [customers, openInvoices, settings] = await Promise.all([
    Customer.find({
      isDeleted: false,
      isActive: true,
      outstandingBalancePaise: { $gt: 0 },
    })
      .sort({ outstandingBalancePaise: -1, shopName: 1 })
      .select(
        "_id customerCode shopName ownerName phone village city district paymentTermsDays outstandingBalancePaise"
      )
      .lean(),
    SalesInvoice.find({
      status: "ISSUED",
      balanceDuePaise: { $gt: 0 },
    })
      .sort({ dueDate: 1, invoiceDate: 1 })
      .select(
        "_id invoiceNumber customerId invoiceDate dueDate grandTotalPaise paidAmountPaise balanceDuePaise"
      )
      .lean(),
    getShopSettings(),
  ]);

  const invoicesByCustomer = new Map<string, OutstandingInvoiceItemDTO[]>();
  for (const inv of openInvoices) {
    const cid = inv.customerId.toString();
    const dueDate = inv.dueDate ? new Date(inv.dueDate) : null;
    const daysOverdue = computeDaysOverdue(dueDate, now);
    const list = invoicesByCustomer.get(cid) ?? [];
    list.push({
      _id: inv._id.toString(),
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate.toISOString(),
      dueDate: dueDate ? dueDate.toISOString() : null,
      grandTotalPaise: inv.grandTotalPaise,
      paidAmountPaise: inv.paidAmountPaise,
      balanceDuePaise: inv.balanceDuePaise,
      daysOverdue,
    });
    invoicesByCustomer.set(cid, list);
  }

  let totalOutstandingPaise = 0;
  let overdueCustomersCount = 0;
  let validWhatsAppCount = 0;

  const accounts: OutstandingCustomerRowDTO[] = customers.map((c) => {
    const cid = c._id.toString();
    const unpaidInvoices = invoicesByCustomer.get(cid) ?? [];
    const maxDaysOverdue = unpaidInvoices.reduce(
      (max, inv) => Math.max(max, inv.daysOverdue),
      0
    );
    const phoneInfo = normalizeIndianWhatsAppPhone(c.phone);

    totalOutstandingPaise += c.outstandingBalancePaise || 0;
    if (maxDaysOverdue > 0) overdueCustomersCount += 1;
    if (phoneInfo.valid) validWhatsAppCount += 1;

    return {
      customerId: cid,
      customerCode: c.customerCode,
      shopName: c.shopName,
      ownerName: c.ownerName || "",
      phone: c.phone || "",
      normalizedPhoneE164: phoneInfo.e164,
      phoneInvalidReason: phoneInfo.reason,
      village: c.village || "",
      city: c.city || "",
      district: c.district || "",
      paymentTermsDays: c.paymentTermsDays ?? 15,
      outstandingBalancePaise: c.outstandingBalancePaise || 0,
      maxDaysOverdue,
      unpaidInvoices,
    };
  });

  return {
    accounts,
    summary: {
      customersCount: accounts.length,
      totalOutstandingPaise,
      unpaidInvoicesCount: openInvoices.length,
      overdueCustomersCount,
      validWhatsAppCount,
    },
    shopSettings: serializeBillingShopHeader(settings),
  };
}
