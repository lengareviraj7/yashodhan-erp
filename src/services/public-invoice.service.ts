import { dbConnect } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { type AuthenticatedActor } from "@/lib/auth-guards";
import { SalesInvoice, type ISalesInvoice } from "@/models/SalesInvoice";
import { Customer } from "@/models/Customer";
import { getShopSettings } from "@/models/ShopSettings";
import { recordAuditLog } from "@/models/AuditLog";
import {
  computePublicTokenExpiry,
  generateInvoicePublicToken,
  isPublicTokenActive,
  isValidPublicTokenFormat,
} from "@/lib/whatsapp/tokens";
import {
  serializeBillingShopHeader,
  serializeSalesInvoice,
  type BillingShopHeaderDTO,
  type SalesInvoiceDTO,
} from "@/services/billing.service";
import { Types } from "mongoose";

export interface PublicInvoiceLinkState {
  publicToken: string;
  publicTokenExpiresAt: string;
  publicTokenRevokedAt: string | null;
}

/**
 * Lazily generates (or reuses active) public bill token on an issued invoice,
 * or revokes an existing link, without altering invoice creation or math.
 */
export async function manageInvoicePublicLink(params: {
  invoiceId: string;
  action: "generate" | "revoke";
  forceRegenerate?: boolean;
  actor: AuthenticatedActor;
}): Promise<{
  publicToken: string | null;
  publicTokenExpiresAt: string | null;
  publicTokenRevokedAt: string | null;
}> {
  if (!Types.ObjectId.isValid(params.invoiceId)) {
    throw new ApiError(400, "Invalid invoice ID");
  }

  await dbConnect();
  const inv = await SalesInvoice.findById(params.invoiceId)
    .select(
      "_id invoiceNumber customerId customerName status publicToken publicTokenExpiresAt publicTokenRevokedAt"
    )
    .lean();

  if (!inv) {
    throw new ApiError(404, "Sales invoice not found");
  }

  if (params.action === "revoke") {
    const revokedAt = new Date();
    await SalesInvoice.updateOne(
      { _id: inv._id },
      { $set: { publicTokenRevokedAt: revokedAt } }
    );
    await recordAuditLog({
      actor: params.actor,
      action: "PUBLIC_INVOICE_LINK_REVOKED",
      entityType: "SALES_INVOICE",
      entityId: inv._id.toString(),
      entityLabel: inv.invoiceNumber,
      summary: `${params.actor.name} revoked the public share link for invoice ${inv.invoiceNumber}`,
      metadata: {
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId.toString(),
      },
    });
    return {
      publicToken: null,
      publicTokenExpiresAt: inv.publicTokenExpiresAt
        ? inv.publicTokenExpiresAt.toISOString()
        : null,
      publicTokenRevokedAt: revokedAt.toISOString(),
    };
  }

  if (inv.status === "CANCELLED") {
    throw new ApiError(
      409,
      "Cannot generate a share link for a cancelled invoice"
    );
  }

  if (!params.forceRegenerate && isPublicTokenActive(inv)) {
    return {
      publicToken: inv.publicToken!,
      publicTokenExpiresAt: inv.publicTokenExpiresAt!.toISOString(),
      publicTokenRevokedAt: null,
    };
  }

  const settings = await getShopSettings();
  const expiryDays = settings.whatsappSettings?.publicLinkExpiryDays ?? 90;
  const now = new Date();
  const newToken = generateInvoicePublicToken();
  const expiresAt = computePublicTokenExpiry(expiryDays, now);

  await SalesInvoice.updateOne(
    { _id: inv._id },
    {
      $set: {
        publicToken: newToken,
        publicTokenExpiresAt: expiresAt,
        publicTokenCreatedAt: now,
      },
      $unset: { publicTokenRevokedAt: 1 },
    }
  );

  await recordAuditLog({
    actor: params.actor,
    action: inv.publicToken
      ? "PUBLIC_INVOICE_LINK_ROTATED"
      : "PUBLIC_INVOICE_LINK_CREATED",
    entityType: "SALES_INVOICE",
    entityId: inv._id.toString(),
    entityLabel: inv.invoiceNumber,
    summary: `${params.actor.name} ${
      inv.publicToken ? "rotated" : "created"
    } public share link for invoice ${inv.invoiceNumber}`,
    metadata: {
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId.toString(),
      expiresAt: expiresAt.toISOString(),
    },
  });

  return {
    publicToken: newToken,
    publicTokenExpiresAt: expiresAt.toISOString(),
    publicTokenRevokedAt: null,
  };
}

export interface PublicInvoiceViewData {
  invoice: SalesInvoiceDTO;
  shopSettings: BillingShopHeaderDTO;
}

/**
 * Look up a single invoice by public token for `/i/[token]`.
 * Returns `null` identically for invalid, expired, revoked, or cancelled invoices,
 * and redacts phone numbers, customer IDs, ledger references, and cost fields.
 */
export async function getPublicInvoiceByToken(
  rawToken: string
): Promise<PublicInvoiceViewData | null> {
  const token = (rawToken ?? "").trim();
  if (!isValidPublicTokenFormat(token)) {
    return null;
  }

  await dbConnect();
  const inv = await SalesInvoice.findOne({ publicToken: token }).lean();
  if (!inv || !isPublicTokenActive(inv as ISalesInvoice)) {
    return null;
  }

  const [settings, customerDoc] = await Promise.all([
    getShopSettings(),
    Customer.findById(inv.customerId)
      .select("ownerName district address state stateCode")
      .lean(),
  ]);

  // Serialize as STAFF to guarantee purchase costs / COGS are omitted, then
  // explicitly strip private customer phone, internal IDs, notes, and token fields.
  const baseDto = serializeSalesInvoice(inv as ISalesInvoice, "STAFF", {
    customerOwnerName: inv.customerOwnerName || customerDoc?.ownerName,
    customerDistrict: inv.customerDistrict || customerDoc?.district,
    customerAddress: inv.customerAddress || customerDoc?.address,
    customerState: inv.customerState || customerDoc?.state,
    customerStateCode: inv.customerStateCode || customerDoc?.stateCode,
    paymentReceiptNumber: null,
  });

  const redactedInvoice: SalesInvoiceDTO = {
    ...baseDto,
    customerId: "",
    customerCode: undefined,
    customerPhone: "",
    paymentReceiptId: null,
    paymentReceiptNumber: undefined,
    notes: "",
    receivedBy: "",
    createdByName: "",
    publicToken: undefined,
    publicTokenExpiresAt: undefined,
    publicTokenRevokedAt: undefined,
  };

  const liveHeader = serializeBillingShopHeader(settings);
  const sellerSnap = inv.sellerSnapshot;
  const baseShop: BillingShopHeaderDTO =
    sellerSnap && sellerSnap.companyName
      ? {
          ...liveHeader,
          companyName: sellerSnap.companyName,
          businessCategory:
            sellerSnap.businessCategory || liveHeader.businessCategory,
          tagline: sellerSnap.tagline ?? liveHeader.tagline,
          logoUrl: sellerSnap.logoUrl ?? liveHeader.logoUrl,
          ownerName: sellerSnap.ownerName ?? liveHeader.ownerName,
          phone: sellerSnap.phone ?? liveHeader.phone,
          email: sellerSnap.email ?? liveHeader.email,
          address: sellerSnap.address ?? liveHeader.address,
          city: sellerSnap.city ?? liveHeader.city,
          state: sellerSnap.state ?? liveHeader.state,
          stateCode: sellerSnap.stateCode ?? liveHeader.stateCode,
          gstin: sellerSnap.gstin ?? liveHeader.gstin,
          upiId: sellerSnap.upiId ?? liveHeader.upiId,
          upiName: sellerSnap.upiName ?? liveHeader.upiName,
          bankName: sellerSnap.bankName ?? liveHeader.bankName,
          bankAccountNo: sellerSnap.bankAccountNo ?? liveHeader.bankAccountNo,
          bankIfsc: sellerSnap.bankIfsc ?? liveHeader.bankIfsc,
          termsAndConditions:
            sellerSnap.termsAndConditions ?? liveHeader.termsAndConditions,
          returnPolicy: sellerSnap.returnPolicy ?? liveHeader.returnPolicy,
        }
      : liveHeader;

  // Omit internal WhatsApp template configuration from public page props
  const redactedShop: BillingShopHeaderDTO = {
    ...baseShop,
    whatsappSettings: undefined,
  };

  return {
    invoice: redactedInvoice,
    shopSettings: redactedShop,
  };
}
