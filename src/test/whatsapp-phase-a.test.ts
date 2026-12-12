import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { Types } from "mongoose";
import type { Session } from "next-auth";

const mockSessionHolder = vi.hoisted(() => ({
  value: null as Session | null,
}));

vi.mock("@/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/auth")>();
  return {
    ...actual,
    auth: vi.fn(async () => mockSessionHolder.value),
  };
});

import { dbConnect } from "@/lib/db";
import { User, hashPassword } from "@/models/User";
import { getShopSettings } from "@/models/ShopSettings";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { Customer } from "@/models/Customer";
import { SalesInvoice } from "@/models/SalesInvoice";
import { AuditLog } from "@/models/AuditLog";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { isPublicInvoicePath } from "@/proxy";
import nextConfig from "../../next.config";
import {
  MAX_PUBLIC_INVOICE_REQUESTS_PER_IP,
  checkAndConsumePublicInvoiceRateLimit,
} from "@/lib/auth/rate-limit";
import {
  buildWaMeUrl,
  normalizeIndianWhatsAppPhone,
} from "@/lib/whatsapp/phone";
import {
  buildInvoiceWhatsAppMessage,
  buildReminderWhatsAppMessage,
} from "@/lib/whatsapp/messages";
import {
  computePublicTokenExpiry,
  generateInvoicePublicToken,
  isPublicTokenActive,
  isValidPublicTokenFormat,
} from "@/lib/whatsapp/tokens";
import { getPublicInvoiceByToken } from "@/services/public-invoice.service";
import { getOutstandingOverview } from "@/services/outstanding.service";
import { POST as billingInvoicesPost } from "@/app/api/billing/invoices/route";
import { POST as billingRestorePost } from "@/app/api/billing/invoices/[id]/restore/route";
import { POST as publicLinkPost } from "@/app/api/billing/invoices/[id]/public-link/route";
import { POST as whatsappLogOpenPost } from "@/app/api/whatsapp/log-open/route";
import { PUT as settingsPut } from "@/app/api/settings/route";

function setSessionForUser(user: {
  _id: Types.ObjectId | string;
  username: string;
  name: string;
  role: "ADMIN" | "STAFF" | "MANAGER" | "BILLING" | "ACCOUNTANT";
}) {
  mockSessionHolder.value = {
    user: {
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: user.role,
      sessionVersion: 1,
      rememberMe: false,
    },
    expires: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  };
}

async function seedAdminCatalogAndCustomer() {
  await dbConnect();
  const settings = await getShopSettings();
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const adminHash = await hashPassword("AdminPass@123");

  const admin = await User.create({
    username: `wa_admin_${suffix}`,
    name: "WhatsApp Admin",
    passwordHash: adminHash,
    role: "ADMIN",
    isActive: true,
    sessionVersion: 1,
  });

  const style = await ProductStyle.create({
    name: "Cotton Oxford Classic",
    styleCode: `WA-${suffix}`,
    category: "Formal",
    fabricType: "Cotton",
    sleeveType: "FULL_SLEEVE",
    fitType: "REGULAR_FIT",
    hsnCode: "6205",
    gstRate: 5,
    status: "ACTIVE",
    isDeleted: false,
    createdBy: admin._id,
  });

  const variantM = await ProductVariant.create({
    productStyleId: style._id,
    sku: `WA-SKU-${suffix}-M`,
    color: "Black",
    size: "M",
    costPricePaise: 25000,
    wholesaleRatePaise: 32000,
    mrpPaise: 49900,
    currentStock: 50,
    defectiveStock: 0,
    minStockLevel: 5,
    isActive: true,
    isDeleted: false,
    createdBy: admin._id,
  });

  const sizeSet = await SizeSet.create({
    setCode: `SET-${suffix}`,
    setName: "Standard Set",
    productStyleId: style._id,
    color: "Black",
    items: [
      {
        productVariantId: variantM._id,
        size: "M",
        qty: 1,
      },
    ],
    totalShirtsPerSet: 1,
    discountType: "NONE",
    discountPaise: 0,
    discountPercentBps: 0,
    isDefault: true,
    isActive: true,
    isDeleted: false,
    createdBy: admin._id,
  });

  const customer = await Customer.create({
    customerCode: `CUST-${suffix}`,
    shopName: "Shree Ganesh Cloth Store",
    ownerName: "Ganesh Shinde",
    phone: "0 98765-43210",
    village: "Vita",
    city: "Khanapur",
    district: "Sangli",
    state: "Maharashtra",
    stateCode: "27",
    paymentTermsDays: 15,
    creditLimitPaise: 0,
    openingBalancePaise: 0,
    totalInvoicedPaise: 0,
    totalPaidPaise: 0,
    totalReturnedPaise: 0,
    outstandingBalancePaise: 0,
    isActive: true,
    isDeleted: false,
    createdBy: admin._id,
  });

  return { admin, settings, style, variantM, sizeSet, customer };
}

describe("WhatsApp Phase A — Links, Phone Normalization, Messages & Security", () => {
  it("keeps all existing non-whatsapp role permissions intact", () => {
    const stripWhatsapp = (perms: ReadonlySet<string>) =>
      [...perms].filter((p) => !p.startsWith("whatsapp:")).sort();

    expect(stripWhatsapp(ROLE_PERMISSIONS.STAFF)).toEqual([
      "billing:create",
      "billing:view",
      "customers:view",
      "dashboard:view",
      "inventory:view",
      "outstanding:view",
      "payments:record",
      "products:view",
      "sizeSets:view",
    ]);

    expect(stripWhatsapp(ROLE_PERMISSIONS.BILLING)).toEqual(
      stripWhatsapp(ROLE_PERMISSIONS.STAFF)
    );

    expect(stripWhatsapp(ROLE_PERMISSIONS.ACCOUNTANT)).toEqual([
      "audit:view",
      "billing:view",
      "customers:manage",
      "customers:view",
      "dashboard:view",
      "expenses:manage",
      "expenses:view",
      "inventory:view",
      "jobWork:view",
      "outstanding:view",
      "payments:record",
      "products:cost",
      "products:view",
      "purchases:create",
      "purchases:view",
      "rawMaterials:view",
      "reports:profit",
      "reports:view",
      "settings:view",
      "sizeSets:view",
      "suppliers:manage",
      "suppliers:view",
    ]);

    expect(stripWhatsapp(ROLE_PERMISSIONS.MANAGER)).toEqual([
      "audit:view",
      "billing:create",
      "billing:view",
      "customers:manage",
      "customers:view",
      "dashboard:view",
      "expenses:view",
      "inventory:adjust",
      "inventory:view",
      "jobWork:manage",
      "jobWork:view",
      "outstanding:view",
      "payments:record",
      "products:cost",
      "products:manage",
      "products:view",
      "purchases:create",
      "purchases:view",
      "rawMaterials:manage",
      "rawMaterials:view",
      "reports:view",
      "settings:view",
      "sizeSets:manage",
      "sizeSets:view",
      "suppliers:manage",
      "suppliers:view",
    ]);

    expect(stripWhatsapp(ROLE_PERMISSIONS.ADMIN)).toContain("financial:modify");
    expect(stripWhatsapp(ROLE_PERMISSIONS.ADMIN)).toContain("users:manage");
    expect(stripWhatsapp(ROLE_PERMISSIONS.ADMIN)).toContain("settings:edit");
  });

  it("normalizes Indian mobile numbers to +91XXXXXXXXXX and rejects invalid inputs", () => {
    expect(normalizeIndianWhatsAppPhone("9876543210")).toEqual({
      valid: true,
      e164: "+919876543210",
      waDigits: "919876543210",
      local10: "9876543210",
      reason: null,
    });

    expect(normalizeIndianWhatsAppPhone("0 98765-43210")).toMatchObject({
      valid: true,
      e164: "+919876543210",
      waDigits: "919876543210",
    });

    expect(normalizeIndianWhatsAppPhone("+91 98765 43210")).toMatchObject({
      valid: true,
      e164: "+919876543210",
      waDigits: "919876543210",
    });

    expect(normalizeIndianWhatsAppPhone("00919876543210")).toMatchObject({
      valid: true,
      e164: "+919876543210",
      waDigits: "919876543210",
    });

    const missing = normalizeIndianWhatsAppPhone("   ");
    expect(missing.valid).toBe(false);
    expect(missing.reason).toMatch(/missing/i);

    const shortNum = normalizeIndianWhatsAppPhone("12345");
    expect(shortNum.valid).toBe(false);
    expect(shortNum.reason).toMatch(/10-digit Indian/i);

    const invalidPrefix = normalizeIndianWhatsAppPhone("5123456789");
    expect(invalidPrefix.valid).toBe(false);

    const waUrl = buildWaMeUrl("919876543210", "Hello Bill #1 & ₹500");
    expect(waUrl).toBe(
      "https://wa.me/919876543210?text=Hello%20Bill%20%231%20%26%20%E2%82%B9500"
    );
  });

  it("builds invoice and reminder WhatsApp messages with editable placeholders and shop payment details", () => {
    const invoiceMsg = buildInvoiceWhatsAppMessage({
      template:
        "Hi {customerName}, Bill {invoiceNo} dated {date} total {amount} due {due}. Link: {billLink} - {companyName}",
      customerName: "Sai Collection",
      invoiceNo: "VFL-2026-0099",
      invoiceDate: "2026-12-11T10:00:00.000Z",
      grandTotalPaise: 450000,
      balanceDuePaise: 150000,
      billLink: "https://erp.example.com/i/abc_secret_token",
      companyName: "Yashodhan Garments",
    });

    expect(invoiceMsg).toContain("Hi Sai Collection");
    expect(invoiceMsg).toContain("VFL-2026-0099");
    expect(invoiceMsg).toContain("4,500.00");
    expect(invoiceMsg).toContain("1,500.00");
    expect(invoiceMsg).toContain("https://erp.example.com/i/abc_secret_token");

    const reminderMsg = buildReminderWhatsAppMessage({
      customerName: "Sai Collection",
      totalOutstandingPaise: 325000,
      unpaidInvoices: [
        { invoiceNumber: "VFL-2026-0010", balanceDuePaise: 200000 },
        { invoiceNumber: "VFL-2026-0011", balanceDuePaise: 125000 },
      ],
      shop: {
        companyName: "Yashodhan Garments",
        upiId: "yashodhan@upi",
        upiName: "Yashodhan Garments",
        bankName: "SBI Vita",
        bankAccountNo: "1234567890",
        bankIfsc: "SBIN0001234",
      },
    });

    expect(reminderMsg).toContain("Sai Collection");
    expect(reminderMsg).toContain("3,250.00");
    expect(reminderMsg).toContain("VFL-2026-0010");
    expect(reminderMsg).toContain("VFL-2026-0011");
    expect(reminderMsg).toContain("UPI ID: yashodhan@upi (Yashodhan Garments)");
    expect(reminderMsg).toContain("Bank: SBI Vita | A/c: 1234567890 | IFSC: SBIN0001234");
  });

  it("validates public token randomness, proxy rules, security headers, and token state checks", async () => {
    const t1 = generateInvoicePublicToken();
    const t2 = generateInvoicePublicToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(isValidPublicTokenFormat(t1)).toBe(true);
    expect(isValidPublicTokenFormat("674f1c9a00112233")).toBe(false);

    expect(isPublicInvoicePath(`/i/${t1}`)).toBe(true);
    expect(isPublicInvoicePath("/customers")).toBe(false);
    expect(isPublicInvoicePath("/api/billing/invoices")).toBe(false);

    const headerRules = await nextConfig.headers!();
    const publicRule = headerRules.find((r) => r.source === "/i/:path*");
    expect(publicRule).toBeDefined();
    expect(publicRule?.headers).toEqual(
      expect.arrayContaining([
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ])
    );
    const cacheHdr = publicRule?.headers.find((h) => h.key === "Cache-Control");
    expect(cacheHdr?.value).toContain("no-store");

    const future = computePublicTokenExpiry(30);
    const past = new Date(Date.now() - 60_000);
    expect(
      isPublicTokenActive({ status: "ISSUED", publicToken: t1, publicTokenExpiresAt: future })
    ).toBe(true);
    expect(
      isPublicTokenActive({ status: "ISSUED", publicToken: t1, publicTokenExpiresAt: past })
    ).toBe(false);
    expect(
      isPublicTokenActive({
        status: "ISSUED",
        publicToken: t1,
        publicTokenExpiresAt: future,
        publicTokenRevokedAt: new Date(),
      })
    ).toBe(false);
    expect(
      isPublicTokenActive({ status: "CANCELLED", publicToken: t1, publicTokenExpiresAt: future })
    ).toBe(false);
  });

  it("lazily creates /i/[token], enforces data isolation, treats invalid/expired/revoked/cancelled identically, and rate-limits by IP", async () => {
    const { admin, customer, sizeSet } = await seedAdminCatalogAndCustomer();
    setSessionForUser(admin);

    // 1. Issue invoice without modifying createWholesaleInvoice: publicToken starts unset
    const createRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          isInterState: false,
          sizeSetLines: [
            {
              sizeSetId: sizeSet._id.toString(),
              setCount: 2,
              gstRate: 5,
            },
          ],
          looseLines: [],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdData = await createRes.json();
    const invoiceId = createdData.invoice._id as string;
    expect(createdData.invoice.publicToken).toBeUndefined();

    const invoiceDbBefore = await SalesInvoice.findById(invoiceId).lean();
    expect(invoiceDbBefore?.publicToken).toBeUndefined();

    // 2. Generate public link lazily via API
    const genRes = await publicLinkPost(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}/public-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      }),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(genRes.status).toBe(200);
    const genData = await genRes.json();
    expect(isValidPublicTokenFormat(genData.publicToken)).toBe(true);

    // Second call returns the same active token
    const genRes2 = await publicLinkPost(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}/public-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      }),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    const genData2 = await genRes2.json();
    expect(genData2.publicToken).toBe(genData.publicToken);

    // 3. Valid token resolves strictly redacted single invoice
    const publicView = await getPublicInvoiceByToken(genData.publicToken);
    expect(publicView).not.toBeNull();
    expect(publicView!.invoice.invoiceNumber).toBe(createdData.invoice.invoiceNumber);
    expect(publicView!.invoice.customerPhone).toBe("");
    expect(publicView!.invoice.customerId).toBe("");
    expect(publicView!.invoice.totalCogsPaise).toBeUndefined();
    expect(publicView!.invoice.publicToken).toBeUndefined();
    expect(publicView!.shopSettings.whatsappSettings).toBeUndefined();
    expect(
      publicView!.invoice.sizeSetLines[0].variantBreakdown[0].costPerPiecePaise
    ).toBeUndefined();

    // 4. Invalid token -> null (renders identical unavailable view)
    expect(await getPublicInvoiceByToken("bad-token")).toBeNull();
    expect(await getPublicInvoiceByToken(generateInvoicePublicToken())).toBeNull();

    // 5. Expired token -> null
    await SalesInvoice.updateOne(
      { _id: invoiceId },
      { $set: { publicTokenExpiresAt: new Date(Date.now() - 10_000) } }
    );
    expect(await getPublicInvoiceByToken(genData.publicToken)).toBeNull();

    // Restore future expiry then test Revoke
    await SalesInvoice.updateOne(
      { _id: invoiceId },
      { $set: { publicTokenExpiresAt: computePublicTokenExpiry(30) } }
    );
    expect(await getPublicInvoiceByToken(genData.publicToken)).not.toBeNull();

    const revokeRes = await publicLinkPost(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}/public-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      }),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(revokeRes.status).toBe(200);
    expect(await getPublicInvoiceByToken(genData.publicToken)).toBeNull();

    // 6. Regenerate token, then Cancel (Restore Bill) -> cancelled invoice token returns null identically
    const genRes3 = await publicLinkPost(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}/public-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      }),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    const genData3 = await genRes3.json();
    expect(await getPublicInvoiceByToken(genData3.publicToken)).not.toBeNull();

    const restoreRes = await billingRestorePost(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Testing cancelled bill link behaviour" }),
      }),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(restoreRes.status).toBe(200);
    expect(await getPublicInvoiceByToken(genData3.publicToken)).toBeNull();

    // 7. IP rate limit blocks requests exceeding MAX_PUBLIC_INVOICE_REQUESTS_PER_IP
    const testIp = "203.0.113.42";
    for (let i = 0; i < MAX_PUBLIC_INVOICE_REQUESTS_PER_IP; i++) {
      const check = await checkAndConsumePublicInvoiceRateLimit(testIp);
      expect(check.allowed).toBe(true);
    }
    const blocked = await checkAndConsumePublicInvoiceRateLimit(testIp);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("logs WhatsApp opens in AuditLog, persists editable templates in Settings, and builds read-only Outstanding overview", async () => {
    const { admin, customer, sizeSet } = await seedAdminCatalogAndCustomer();
    setSessionForUser(admin);

    // Issue one credit invoice so Outstanding overview lists this buyer
    const createRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          isInterState: false,
          sizeSetLines: [
            {
              sizeSetId: sizeSet._id.toString(),
              setCount: 1,
              gstRate: 5,
            },
          ],
          looseLines: [],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const invJson = await createRes.json();

    // Verify read-only Outstanding overview returns customer & unpaid bill accurately
    const overview = await getOutstandingOverview();
    expect(overview.accounts).toHaveLength(1);
    expect(overview.accounts[0].normalizedPhoneE164).toBe("+919876543210");
    expect(overview.accounts[0].unpaidInvoices).toHaveLength(1);
    expect(overview.accounts[0].unpaidInvoices[0].invoiceNumber).toBe(
      invJson.invoice.invoiceNumber
    );

    // Log WhatsApp open to AuditLog
    const logRes = await whatsappLogOpenPost(
      new NextRequest("http://localhost/api/whatsapp/log-open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messageType: "INVOICE",
          customerId: customer._id.toString(),
          customerName: customer.shopName,
          phone: customer.phone,
          invoiceId: invJson.invoice._id,
          invoiceNumber: invJson.invoice.invoiceNumber,
          source: "TEST_SUITE",
        }),
      })
    );
    expect(logRes.status).toBe(201);

    const auditRow = await AuditLog.findOne({ action: "WHATSAPP_OPENED" }).lean();
    expect(auditRow).not.toBeNull();
    expect(auditRow?.entityType).toBe("WHATSAPP");
    expect(auditRow?.metadata?.phoneE164).toBe("+919876543210");

    // Save custom WhatsApp templates in Settings
    const settingsRes = await settingsPut(
      new Request("http://localhost/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: "Yashodhan Garments",
          invoicePrefix: "VFL",
          jobChallanPrefix: "JOB",
          purchasePrefix: "PUR",
          returnPrefix: "SRN",
          receiptPrefix: "RCP",
          paymentPrefix: "PAY",
          expensePrefix: "EXP",
          defaultSizes: ["M", "L", "XL"],
          lowStockThreshold: 10,
          whatsappSettings: {
            invoiceTemplate: "Custom Bill {invoiceNo} for {customerName}: {billLink}",
            reminderTemplate: "Custom Reminder {amount} -> {upiId}",
            publicLinkExpiryDays: 45,
          },
        }),
      })
    );
    expect(settingsRes.status).toBe(200);
    const settingsData = await settingsRes.json();
    expect(settingsData.settings.whatsappSettings).toEqual({
      invoiceTemplate: "Custom Bill {invoiceNo} for {customerName}: {billLink}",
      reminderTemplate: "Custom Reminder {amount} -> {upiId}",
      publicLinkExpiryDays: 45,
    });
  });
});
