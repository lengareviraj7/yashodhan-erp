import { describe, it, expect, vi, beforeEach } from "vitest";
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
import { amountInWordsINR } from "@/lib/format";
import { User, hashPassword } from "@/models/User";
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant, type IProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { Customer } from "@/models/Customer";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { SalesInvoice } from "@/models/SalesInvoice";
import { PaymentReceipt } from "@/models/PaymentReceipt";
import { StockMovement } from "@/models/StockMovement";
import { AuditLog } from "@/models/AuditLog";
import {
  calculateWholesaleInvoicePaise,
  mergePrintSetLines,
  normalizePhoneForMatch,
} from "@/lib/domain/product-pricing";
import {
  buildInvoicePdfFilename,
  computePdfPageLayout,
} from "@/lib/invoice-pdf";
import { POST as customersPost } from "@/app/api/customers/route";
import { GET as billingBootstrapGet } from "@/app/api/billing/bootstrap/route";
import {
  GET as billingInvoicesGet,
  POST as billingInvoicesPost,
} from "@/app/api/billing/invoices/route";
import { GET as billingInvoiceDetailGet } from "@/app/api/billing/invoices/[id]/route";
import { POST as billingInvoiceRestorePost } from "@/app/api/billing/invoices/[id]/restore/route";
import { POST as sizeSetsPost } from "@/app/api/size-sets/route";
import { POST as productsPost } from "@/app/api/products/route";
import {
  GET as salesReturnsGet,
  POST as salesReturnsPost,
} from "@/app/api/sales-returns/route";
import { GET as salesReturnableGet } from "@/app/api/sales-returns/returnable/route";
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

async function seedBillingContext() {
  await dbConnect();
  await getShopSettings();
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const [adminHash, staffHash, acctHash] = await Promise.all([
    hashPassword("AdminPass@123"),
    hashPassword("StaffPass@123"),
    hashPassword("AcctPass@123"),
  ]);

  const [admin, staff, accountant] = await Promise.all([
    User.create({
      username: `bill_admin_${suffix}`,
      name: "Billing Admin",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `bill_staff_${suffix}`,
      name: "POS Counter Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `bill_acct_${suffix}`,
      name: "Accounts Viewer",
      passwordHash: acctHash,
      role: "ACCOUNTANT",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);

  const style = await ProductStyle.create({
    styleCode: `LN001_${suffix.toUpperCase()}`,
    name: "Linen Shirt",
    category: "Casual",
    fabricType: "Linen",
    gstRate: 5,
    status: "ACTIVE",
    createdBy: admin._id,
  });

  const specs = [
    { size: "S", stock: 20, rate: 30000, cost: 20000 },
    { size: "M", stock: 30, rate: 32000, cost: 21000 },
    { size: "L", stock: 15, rate: 34000, cost: 22000 },
    { size: "XL", stock: 18, rate: 36000, cost: 23000 },
    { size: "XXL", stock: 12, rate: 38000, cost: 24000 },
  ];

  const variants: Record<string, IProductVariant> = {};
  for (const s of specs) {
    const doc = await new ProductVariant({
      productStyleId: style._id,
      color: "Black",
      size: s.size,
      sku: `LN001-${suffix.toUpperCase()}-BLK-${s.size}`,
      costPricePaise: s.cost,
      wholesaleRatePaise: s.rate,
      currentStock: s.stock,
      minStockLevel: 5,
      isActive: true,
      createdBy: admin._id,
    }).save();
    variants[s.size] = doc;
  }

  const sizeSet = await SizeSet.create({
    productStyleId: style._id,
    color: "Black",
    setName: "5-Pc Black Assortment",
    setCode: `SET-${suffix.toUpperCase()}`,
    items: specs.map((s) => ({
      productVariantId: variants[s.size]._id,
      size: s.size,
      qty: 1,
    })),
    totalShirtsPerSet: 5,
    isDefault: true,
    isActive: true,
    createdBy: admin._id,
  });

  const customer = await Customer.create({
    customerCode: `CUST-${suffix.toUpperCase()}`,
    shopName: "Sai Collection",
    ownerName: "Rahul Patil",
    phone: "9876543210",
    village: "Vita",
    city: "Khanapur",
    district: "Sangli",
    state: "Maharashtra",
    stateCode: "27",
    openingBalancePaise: 500000, // ₹5,000
    outstandingBalancePaise: 500000,
    isActive: true,
    createdBy: admin._id,
  });

  await CustomerLedgerEntry.create({
    customerId: customer._id,
    entryDate: new Date("2026-10-01"),
    entryType: "OPENING_BALANCE",
    debitPaise: 500000,
    creditPaise: 0,
    runningBalancePaise: 500000,
    referenceType: "CUSTOMER",
    referenceId: customer._id,
    referenceNumber: customer.customerCode,
    description: "Opening balance for Sai Collection",
    createdBy: admin._id,
  });

  return { admin, staff, accountant, style, variants, sizeSet, customer, suffix };
}

describe("Wholesale Billing / POS Module", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("bills Complete Size Sets + Loose Sizes together, deducts combined stock size-wise, records ledger + payment + audit atomically", async () => {
    const { admin, variants, sizeSet, customer } = await seedBillingContext();
    setSessionForUser(admin);

    // 3 sets of S1 M1 L1 XL1 XXL1 (15 pcs, ₹1,700/set = ₹5,100)
    // + Loose L: 4 pcs (4*340 = ₹1,360) + XL: 2 pcs (2*360 = ₹720) -> Loose ₹2,080
    // Gross = ₹7,180.00 (718000 paise); 5% GST Exclusive = ₹359.00 (CGST ₹179.50 + SGST ₹179.50)
    // Grand Total = ₹7,539.00 (753900 paise); Pay ₹3,539.00 via UPI => Balance = ₹4,000.00
    const res = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 3 }],
          looseLines: [
            { productVariantId: variants.L._id.toString(), quantity: 4 },
            { productVariantId: variants.XL._id.toString(), quantity: 2 },
          ],
          paymentMode: "UPI",
          amountReceived: 3539,
          referenceNo: "UPI-BILL-991",
          notes: "Urgent Sangli bus parcel",
          idempotencyKey: `idem-pos-1-${Date.now()}`,
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.deduplicated).toBe(false);
    expect(body.invoice.invoiceNumber).toMatch(/^VFL-\d{4}-\d{4}$/);
    expect(body.invoice.totalSetCount).toBe(3);
    expect(body.invoice.totalPieces).toBe(21); // 15 + 6
    expect(body.invoice.grossAmountPaise).toBe(718000);
    expect(body.invoice.subtotalTaxablePaise).toBe(718000);
    expect(body.invoice.cgstPaise).toBe(17950);
    expect(body.invoice.sgstPaise).toBe(17950);
    expect(body.invoice.igstPaise).toBe(0);
    expect(body.invoice.grandTotalPaise).toBe(753900);
    expect(body.invoice.paidAmountPaise).toBe(353900);
    expect(body.invoice.balanceDuePaise).toBe(400000);
    expect(body.invoice.paymentStatus).toBe("PARTIAL");
    expect(body.invoice.paymentReceiptNumber).toMatch(/^RCP-\d{4}-\d{4}$/);

    // Verify exact combined stock deductions per size
    const freshS = await ProductVariant.findById(variants.S._id).lean();
    const freshM = await ProductVariant.findById(variants.M._id).lean();
    const freshL = await ProductVariant.findById(variants.L._id).lean();
    const freshXL = await ProductVariant.findById(variants.XL._id).lean();
    const freshXXL = await ProductVariant.findById(variants.XXL._id).lean();

    expect(freshS?.currentStock).toBe(17); // 20 - 3
    expect(freshM?.currentStock).toBe(27); // 30 - 3
    expect(freshL?.currentStock).toBe(8); // 15 - (3 + 4)
    expect(freshXL?.currentStock).toBe(13); // 18 - (3 + 2)
    expect(freshXXL?.currentStock).toBe(9); // 12 - 3

    // Verify 5 StockMovement SALE_OUT entries created
    const movements = await StockMovement.find({
      referenceId: new Types.ObjectId(body.invoice._id),
      movementType: "SALE_OUT",
    }).lean();
    expect(movements).toHaveLength(5);

    // Verify customer outstanding updated cleanly: ₹5,000 + ₹7,539 - ₹3,539 = ₹9,000 (900000 paise)
    const freshCust = await Customer.findById(customer._id).lean();
    expect(freshCust?.totalInvoicedPaise).toBe(753900);
    expect(freshCust?.totalPaidPaise).toBe(353900);
    expect(freshCust?.outstandingBalancePaise).toBe(900000);

    // Verify ledger entries in chronological order
    const ledger = await CustomerLedgerEntry.find({ customerId: customer._id })
      .sort({ _id: 1 })
      .lean();
    expect(ledger).toHaveLength(3);
    expect(ledger[1].entryType).toBe("SALES_INVOICE");
    expect(ledger[1].runningBalancePaise).toBe(1253900);
    expect(ledger[2].entryType).toBe("PAYMENT_RECEIPT");
    expect(ledger[2].runningBalancePaise).toBe(900000);

    // Verify PaymentReceipt & AuditLog
    const receipt = await PaymentReceipt.findById(body.invoice.paymentReceiptId).lean();
    expect(receipt?.amountPaise).toBe(353900);
    expect(receipt?.allocations[0]?.allocatedPaise).toBe(353900);

    const audit = await AuditLog.findOne({
      action: "INVOICE_CREATED",
      entityId: body.invoice._id,
    }).lean();
    expect(audit).toBeTruthy();
  });

  it("prevents negative stock across combined Size Set + Loose quantities and rolls back atomically", async () => {
    const { admin, variants, sizeSet, customer } = await seedBillingContext();
    setSessionForUser(admin);

    // Size L has 15 stock; 3 sets need 3 + loose needs 14 => 17 > 15!
    const failRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 3 }],
          looseLines: [
            { productVariantId: variants.L._id.toString(), quantity: 14 },
          ],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );

    expect(failRes.status).toBe(400);
    const errBody = await failRes.json();
    expect(errBody.error).toMatch(/Insufficient stock/i);

    // Zero partial mutations should exist (rollback intact)
    const freshS = await ProductVariant.findById(variants.S._id).lean();
    const freshL = await ProductVariant.findById(variants.L._id).lean();
    expect(freshS?.currentStock).toBe(20);
    expect(freshL?.currentStock).toBe(15);
    expect(await SalesInvoice.countDocuments({ customerId: customer._id })).toBe(0);
    expect(
      await CustomerLedgerEntry.countDocuments({
        customerId: customer._id,
        entryType: "SALES_INVOICE",
      })
    ).toBe(0);
  });

  it("respects ShopSettings tax modes (INCLUSIVE, IGST, GST disabled) plus CHEQUE and CREDIT sales", async () => {
    const { admin, variants, customer } = await seedBillingContext();
    setSessionForUser(admin);

    // 1. Inter-state IGST with GST Inclusive pricing + 12% per-item GST on full CREDIT
    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: true, taxMode: "INCLUSIVE", roundOffEnabled: true } }
    );
    await Customer.updateOne(
      { _id: customer._id },
      { $set: { stateCode: "29", state: "Karnataka" } }
    );

    const creditRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          looseLines: [
            {
              productVariantId: variants.S._id.toString(),
              quantity: 10, // 10 * 300 = ₹3,000 inclusive
              gstRate: 12,
            },
          ],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );

    expect(creditRes.status).toBe(201);
    const creditBody = await creditRes.json();
    expect(creditBody.invoice.isInterState).toBe(true);
    expect(creditBody.invoice.taxMode).toBe("INCLUSIVE");
    expect(creditBody.invoice.grandTotalPaise).toBe(300000);
    expect(creditBody.invoice.cgstPaise).toBe(0);
    expect(creditBody.invoice.sgstPaise).toBe(0);
    expect(creditBody.invoice.igstPaise).toBeGreaterThan(0);
    expect(creditBody.invoice.subtotalTaxablePaise + creditBody.invoice.igstPaise).toBe(
      300000
    );
    expect(creditBody.invoice.paymentStatus).toBe("UNPAID");
    expect(creditBody.invoice.paymentReceiptId).toBeNull();

    // 2. Disable GST in ShopSettings -> bill paid in full via CHEQUE
    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: false, taxMode: "EXCLUSIVE" } }
    );

    const chequeRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          looseLines: [
            { productVariantId: variants.M._id.toString(), quantity: 5 }, // 5 * 320 = ₹1,600
          ],
          paymentMode: "CHEQUE",
          amountReceived: 1600,
          referenceNo: "CHQ-448811",
        }),
      })
    );

    expect(chequeRes.status).toBe(201);
    const chequeBody = await chequeRes.json();
    expect(chequeBody.invoice.gstEnabled).toBe(false);
    expect(chequeBody.invoice.totalGstPaise).toBe(0);
    expect(chequeBody.invoice.grandTotalPaise).toBe(160000);
    expect(chequeBody.invoice.paidAmountPaise).toBe(160000);
    expect(chequeBody.invoice.balanceDuePaise).toBe(0);
    expect(chequeBody.invoice.paymentStatus).toBe("PAID");
    expect(chequeBody.invoice.paymentMode).toBe("CHEQUE");
  });

  it("prevents duplicate submissions via idempotencyKey and enforces STAFF cost redaction & ACCOUNTANT 403", async () => {
    const { staff, accountant, variants, sizeSet, customer } =
      await seedBillingContext();

    // Restore GST defaults cleanly
    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: true, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    // STAFF bootstrap should redact costPricePaise
    setSessionForUser(staff);
    const bootRes = await billingBootstrapGet(
      new NextRequest("http://localhost/api/billing/bootstrap")
    );
    expect(bootRes.status).toBe(200);
    const bootText = await bootRes.text();
    expect(bootText).not.toContain("costPricePaise");

    // STAFF creates an invoice with idempotencyKey twice
    const idemKey = `idem-dedup-${Date.now()}`;
    const payload = JSON.stringify({
      customerId: customer._id.toString(),
      invoiceDate: "2026-11-12",
      sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 1 }],
      paymentMode: "CASH",
      amountReceived: 1785,
      idempotencyKey: idemKey,
    });

    const first = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
      })
    );
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const firstText = JSON.stringify(firstBody);
    expect(firstText).not.toContain("totalCogsPaise");
    expect(firstText).not.toContain("costPerPiecePaise");

    const second = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
      })
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.deduplicated).toBe(true);
    expect(secondBody.invoice.invoiceNumber).toBe(firstBody.invoice.invoiceNumber);

    // Stock only deducted ONCE (S went from 20 -> 19, not 18)
    const freshS = await ProductVariant.findById(variants.S._id).lean();
    expect(freshS?.currentStock).toBe(19);

    // STAFF detail & list also redact cost fields
    const detailRes = await billingInvoiceDetailGet(
      new NextRequest(
        `http://localhost/api/billing/invoices/${firstBody.invoice._id}`
      ),
      { params: Promise.resolve({ id: firstBody.invoice._id }) }
    );
    expect(detailRes.status).toBe(200);
    const detailText = await detailRes.text();
    expect(detailText).not.toContain("totalCogsPaise");
    expect(detailText).not.toContain("costPerPiecePaise");

    const listRes = await billingInvoicesGet(
      new NextRequest("http://localhost/api/billing/invoices")
    );
    expect(listRes.status).toBe(200);

    // ACCOUNTANT has billing:view but NOT billing:create -> 403 on POST
    setSessionForUser(accountant);
    const acctPost = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          looseLines: [
            { productVariantId: variants.S._id.toString(), quantity: 1 },
          ],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(acctPost.status).toBe(403);
  });

  it("formats INR amount in words accurately including lakhs, crores, and paise", () => {
    expect(amountInWordsINR(0)).toBe("Rupees Zero Only");
    expect(amountInWordsINR(930300)).toBe(
      "Rupees Nine Thousand Three Hundred Three Only"
    );
    expect(amountInWordsINR(12456050)).toBe(
      "Rupees One Lakh Twenty Four Thousand Five Hundred Sixty and Fifty Paise Only"
    );
    expect(amountInWordsINR(2050000000)).toBe(
      "Rupees Two Crore Five Lakh Only"
    );
    expect(amountInWordsINR(20500000000)).toBe(
      "Rupees Twenty Crore Fifty Lakh Only"
    );
  });

  it("preserves saved invoice product names, size combinations, prices, customer, and seller snapshots even after catalog & settings changes", async () => {
    const { admin, style, sizeSet, variants, customer } =
      await seedBillingContext();
    setSessionForUser(admin);

    // Configure seller identity, return policy & A5 default format via PUT /api/settings
    const settingsRes = await settingsPut(
      new Request("http://localhost/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          companyName: "Yashodhan Shirts Originals",
          businessCategory: "Shirt Manufacturer & Wholesaler",
          tagline: "Pure Cotton & Linen Wholesale",
          phone: "9822001122",
          email: "dispatch@yashodhan.test",
          address: "Plot 12, Textile Park",
          city: "Ichalkaranji",
          state: "Maharashtra",
          stateCode: "27",
          gstin: "27AAAAA0000A1Z5",
          gstEnabled: true,
          defaultGstRate: 5,
          taxMode: "EXCLUSIVE",
          roundOffEnabled: true,
          defaultPrintFormat: "A5",
          invoicePrefix: "VFL",
          jobChallanPrefix: "JOB",
          purchasePrefix: "PUR",
          returnPrefix: "SRN",
          receiptPrefix: "RCP",
          paymentPrefix: "PAY",
          expensePrefix: "EXP",
          defaultSizes: ["S", "M", "L", "XL", "XXL", "3XL"],
          lowStockThreshold: 10,
          defaultCreditDays: 15,
          termsAndConditions: "Original invoice terms apply.",
          returnPolicy: "7-day manufacturing defect exchange only.",
        }),
      })
    );
    expect(settingsRes.status).toBe(200);

    // Reject unsafe javascript: logo URL
    const unsafeLogoRes = await settingsPut(
      new Request("http://localhost/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          companyName: "Yashodhan Shirts Originals",
          logoUrl: "javascript:alert(1)",
          invoicePrefix: "VFL",
          jobChallanPrefix: "JOB",
          purchasePrefix: "PUR",
          returnPrefix: "SRN",
          receiptPrefix: "RCP",
          paymentPrefix: "PAY",
          expensePrefix: "EXP",
          defaultSizes: ["S", "M", "L", "XL", "XXL", "3XL"],
          lowStockThreshold: 10,
        }),
      })
    );
    expect(unsafeLogoRes.status).toBe(400);

    // Issue invoice with 3 sets (15 pcs)
    const createRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-12",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 3 }],
          paymentMode: "CASH",
          amountReceived: 5355,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    const invoiceId = createdBody.invoice._id;

    // Now mutate catalog product name, styleCode, variant rate, size set name/composition, customer name/owner, AND shop settings!
    await ProductStyle.updateOne(
      { _id: style._id },
      { $set: { name: "Renamed Satin Shirt", styleCode: "SAT999", hsnCode: "6206" } }
    );
    await ProductVariant.updateOne(
      { _id: variants.S._id },
      { $set: { wholesaleRatePaise: 99900 } }
    );
    await SizeSet.updateOne(
      { _id: sizeSet._id },
      {
        $set: {
          setName: "Modified 2-Pc Mini Set",
          items: [
            {
              productVariantId: variants.S._id,
              sku: variants.S.sku,
              size: "S",
              qty: 2,
            },
          ],
        },
      }
    );
    await Customer.updateOne(
      { _id: customer._id },
      {
        $set: {
          shopName: "New Shop Name After Edit",
          ownerName: "Changed Owner",
          address: "Changed Address",
          phone: "9999988888",
        },
      }
    );
    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      {
        $set: {
          companyName: "Rebranded Textiles Co.",
          returnPolicy: "No returns allowed anymore.",
        },
      }
    );

    // Fetch saved invoice detail -> MUST retain 100% original values!
    const detailRes = await billingInvoiceDetailGet(
      new NextRequest(`http://localhost/api/billing/invoices/${invoiceId}`),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();

    expect(detail.invoice.sizeSetLines[0].productName).toBe("Linen Shirt");
    expect(detail.invoice.sizeSetLines[0].styleCode).toBe(style.styleCode);
    expect(detail.invoice.sizeSetLines[0].setName).toBe("5-Pc Black Assortment");
    expect(detail.invoice.sizeSetLines[0].setCount).toBe(3);
    expect(detail.invoice.sizeSetLines[0].totalPieces).toBe(15);
    expect(detail.invoice.sizeSetLines[0].setRatePaise).toBe(170000);
    expect(detail.invoice.sizeSetLines[0].variantBreakdown).toHaveLength(5);
    expect(
      detail.invoice.sizeSetLines[0].variantBreakdown.map(
        (b: { size: string; totalQty: number }) => `${b.size}:${b.totalQty}`
      )
    ).toEqual(["S:3", "M:3", "L:3", "XL:3", "XXL:3"]);
    expect(detail.invoice.grandTotalPaise).toBe(535500);
    expect(detail.invoice.customerName).toBe("Sai Collection");
    expect(detail.invoice.customerOwnerName).toBe("Rahul Patil");
    expect(detail.shopSettings.companyName).toBe("Yashodhan Shirts Originals");
    expect(detail.shopSettings.returnPolicy).toBe(
      "7-day manufacturing defect exchange only."
    );
  });

  it("exposes sibling-colour SizeSets without altering existing stock data and bills multiple colour sets in one invoice", async () => {
    const { admin, style, sizeSet, variants, customer, suffix } =
      await seedBillingContext();
    setSessionForUser(admin);

    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: false, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    // Add Blue and Orange variants with existing stock, WITHOUT creating SizeSet docs for them
    const blueVariants: Record<string, IProductVariant> = {};
    const orangeVariants: Record<string, IProductVariant> = {};
    for (const sz of ["S", "M", "L", "XL", "XXL"]) {
      const rate = variants[sz].wholesaleRatePaise;
      blueVariants[sz] = await new ProductVariant({
        productStyleId: style._id,
        color: "Blue",
        size: sz,
        sku: `LN001-${suffix.toUpperCase()}-BLU-${sz}`,
        costPricePaise: variants[sz].costPricePaise,
        wholesaleRatePaise: rate + 1000, // ₹10 higher per piece on Blue
        currentStock: 10,
        minStockLevel: 5,
        isActive: true,
        createdBy: admin._id,
      }).save();

      orangeVariants[sz] = await new ProductVariant({
        productStyleId: style._id,
        color: "Orange",
        size: sz,
        sku: `LN001-${suffix.toUpperCase()}-ORG-${sz}`,
        costPricePaise: variants[sz].costPricePaise,
        wholesaleRatePaise: rate,
        currentStock: 8,
        minStockLevel: 5,
        isActive: true,
        createdBy: admin._id,
      }).save();
    }

    // Bootstrap MUST project Black's SizeSet onto Blue and Orange using each colour's own stock & rates
    const bootRes = await billingBootstrapGet(
      new NextRequest("http://localhost/api/billing/bootstrap")
    );
    expect(bootRes.status).toBe(200);
    const boot = await bootRes.json();
    const catalogStyle = boot.catalogProducts.find(
      (p: { _id: string }) => p._id === style._id.toString()
    );
    expect(catalogStyle).toBeTruthy();

    const blackOpt = catalogStyle.colors.find(
      (c: { color: string }) => c.color === "Black"
    );
    const blueOpt = catalogStyle.colors.find(
      (c: { color: string }) => c.color === "Blue"
    );
    const orangeOpt = catalogStyle.colors.find(
      (c: { color: string }) => c.color === "Orange"
    );

    expect(blackOpt.sizeSets).toHaveLength(1);
    expect(blueOpt.sizeSets).toHaveLength(1);
    expect(orangeOpt.sizeSets).toHaveLength(1);
    expect(blueOpt.sizeSets[0].availableCompleteSets).toBe(10);
    expect(blueOpt.sizeSets[0].finalSetPricePaise).toBe(175000); // 1700 + 5*10 = ₹1,750
    expect(orangeOpt.sizeSets[0].availableCompleteSets).toBe(8);
    expect(orangeOpt.sizeSets[0].finalSetPricePaise).toBe(170000);

    // Bill Black (1 set = ₹1,700) + Blue (2 sets = ₹3,500) + Orange (1 set = ₹1,700) => ₹6,900
    const invRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-11-15",
          sizeSetLines: [
            { sizeSetId: blackOpt.sizeSets[0]._id, color: "Black", setCount: 1 },
            { sizeSetId: blueOpt.sizeSets[0]._id, color: "Blue", setCount: 2 },
            { sizeSetId: orangeOpt.sizeSets[0]._id, color: "Orange", setCount: 1 },
          ],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );

    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    expect(invBody.invoice.totalSetCount).toBe(4);
    expect(invBody.invoice.totalPieces).toBe(20);
    expect(invBody.invoice.grandTotalPaise).toBe(690000);
    expect(invBody.invoice.sizeSetLines.map((l: { color: string }) => l.color)).toEqual([
      "Black",
      "Blue",
      "Orange",
    ]);

    // Verify stock deducted independently per colour
    const freshBlackL = await ProductVariant.findById(variants.L._id).lean();
    const freshBlueL = await ProductVariant.findById(blueVariants.L._id).lean();
    const freshOrangeL = await ProductVariant.findById(orangeVariants.L._id).lean();
    expect(freshBlackL?.currentStock).toBe(14); // 15 - 1
    expect(freshBlueL?.currentStock).toBe(8); // 10 - 2
    expect(freshOrangeL?.currentStock).toBe(7); // 8 - 1

    // Also verify SizeSet creation API supports creating multiple colours at once
    const multiSetRes = await sizeSetsPost(
      new Request("http://localhost/api/size-sets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: style._id.toString(),
          colors: ["Black", "Blue", "Orange"],
          name: "3-Pc Core Ratio",
          code: `CORE3-${suffix.toUpperCase()}`,
          items: [
            { size: "M", qty: 1 },
            { size: "L", qty: 1 },
            { size: "XL", qty: 1 },
          ],
          isDefault: false,
          isActive: true,
        }),
      })
    );
    expect(multiSetRes.status).toBe(201);
    const multiSetBody = await multiSetRes.json();
    expect(multiSetBody.sizeSets).toHaveLength(3);
    expect(
      multiSetBody.sizeSets.map((s: { color: string }) => s.color)
    ).toEqual(["Black", "Blue", "Orange"]);
    expect(sizeSet._id).toBeTruthy();
  });

  it("persists place, receivedBy, customer detail overrides, and separate line/bill discounts", async () => {
    const { admin, sizeSet, variants, customer } = await seedBillingContext();
    setSessionForUser(admin);

    await settingsPut(
      new Request("http://localhost/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          gstEnabled: true,
          taxMode: "EXCLUSIVE",
          roundOffEnabled: true,
          defaultPrintFormat: "CLASSIC",
        }),
      })
    );

    const res = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          place: "Tasgaon",
          customerName: "Patil Mens Wear (Updated)",
          customerAddress: "Station Road, Near Bus Stand, Tasgaon",
          customerPhone: "9822011223",
          customerGstin: "27ABCDE1234F1Z5",
          sizeSetLines: [
            {
              sizeSetId: sizeSet._id.toString(),
              color: "Black",
              setCount: 1,
              discountType: "PERCENT",
              discountValue: 10,
            },
          ],
          looseLines: [
            {
              productVariantId: variants.M._id.toString(),
              quantity: 2,
              discountType: "NONE",
              discountValue: 0,
            },
          ],
          billDiscountType: "FIXED",
          billDiscountValue: 50,
          paymentMode: "UPI",
          amountReceived: 2000,
          referenceNo: "UPI-REF-901",
          notes: "Bundle 1 — Verify sizes on delivery",
          receivedBy: "Suresh Patil",
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    const inv = body.invoice;

    expect(inv.place).toBe("Tasgaon");
    expect(inv.receivedBy).toBe("Suresh Patil");
    expect(inv.customerName).toBe("Patil Mens Wear (Updated)");
    expect(inv.customerAddress).toBe("Station Road, Near Bus Stand, Tasgaon");
    expect(inv.customerPhone).toBe("9822011223");
    expect(inv.customerGstin).toBe("27ABCDE1234F1Z5");

    // Set gross: 170000, 10% line discount = 17000
    // Loose gross: 2 * 32000 = 64000, line discount = 0
    // Subtotal after line discount = 234000 - 17000 = 217000
    // Bill discount = 5000 (₹50)
    expect(inv.grossAmountPaise).toBe(234000);
    expect(inv.lineDiscountTotalPaise).toBe(17000);
    expect(inv.billDiscountPaise).toBe(5000);
    expect(inv.discountPaise).toBe(22000);
    expect(inv.sizeSetLines[0].lineDiscountPaise).toBe(17000);

    const detailRes = await billingInvoiceDetailGet(
      new NextRequest(`http://localhost/api/billing/invoices/${inv._id}`),
      { params: Promise.resolve({ id: inv._id }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.invoice.place).toBe("Tasgaon");
    expect(detail.invoice.receivedBy).toBe("Suresh Patil");
    expect(detail.invoice.customerAddress).toBe(
      "Station Road, Near Bus Stand, Tasgaon"
    );
    expect(detail.shopSettings.defaultPrintFormat).toBe("CLASSIC");
  });

  it("shows a newly created one-time product and its multi-colour size sets immediately in billing", async () => {
    const { admin, customer } = await seedBillingContext();
    setSessionForUser(admin);

    const suffix = Date.now().toString(36).toUpperCase();
    const styleCode = `ONETIME-${suffix}`;
    const colors = ["Black", "Blue", "White"];
    const sizes = ["M", "L", "XL"];

    const variants = colors.flatMap((color) =>
      sizes.map((size) => ({
        color,
        size,
        sku: `${styleCode}-${color.slice(0, 3).toUpperCase()}-${size}`,
        openingStock: 10,
        unitCost: 220,
        wholesalePrice: color === "White" ? 320 : 300,
        mrp: 599,
        minStockLevel: 5,
        isActive: true,
      }))
    );

    const sizeSets = [
      ...colors.map((color) => ({
        name: "Standard Set",
        code: `${styleCode}-${color.slice(0, 3).toUpperCase()}-STD`,
        color,
        items: sizes.map((size) => ({ size, qty: 1 })),
        discountType: "NONE" as const,
        discountValue: 0,
        isDefault: true,
        isActive: true,
      })),
      ...colors.map((color) => ({
        name: "1-2-1 Core Set",
        code: `${styleCode}-${color.slice(0, 3).toUpperCase()}-CORE`,
        color,
        items: [
          { size: "M", qty: 1 },
          { size: "L", qty: 2 },
          { size: "XL", qty: 1 },
        ],
        discountType: "NONE" as const,
        discountValue: 0,
        isDefault: false,
        isActive: true,
      })),
    ];

    const createRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode,
          name: "One-Time Multi-Colour Twill",
          category: "CASUAL",
          fabricType: "Cotton Twill",
          gstRate: 5,
          colors,
          variants,
          sizeSets,
          status: "ACTIVE",
        }),
      })
    );

    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.product.styleCode).toBe(styleCode);
    expect(createdBody.product.variants).toHaveLength(9);
    expect(createdBody.product.sizeSets).toHaveLength(6);

    const bootRes = await billingBootstrapGet(
      new NextRequest("http://localhost/api/billing/bootstrap")
    );
    expect(bootRes.status).toBe(200);
    const boot = await bootRes.json();
    const billingProduct = boot.catalogProducts.find(
      (p: { _id: string }) => p._id === createdBody.product._id
    );
    expect(billingProduct).toBeTruthy();
    expect(billingProduct.colors.map((c: { color: string }) => c.color)).toEqual(
      expect.arrayContaining(colors)
    );

    const blackOpt = billingProduct.colors.find(
      (c: { color: string }) => c.color === "Black"
    );
    const blueOpt = billingProduct.colors.find(
      (c: { color: string }) => c.color === "Blue"
    );
    const whiteOpt = billingProduct.colors.find(
      (c: { color: string }) => c.color === "White"
    );
    expect(blackOpt.sizeSets).toHaveLength(2);
    expect(blueOpt.sizeSets).toHaveLength(2);
    expect(whiteOpt.sizeSets).toHaveLength(2);

    const blackStd = blackOpt.sizeSets.find(
      (s: { setName: string }) => s.setName === "Standard Set"
    );
    const blueCore = blueOpt.sizeSets.find(
      (s: { setName: string }) => s.setName === "1-2-1 Core Set"
    );
    const whiteStd = whiteOpt.sizeSets.find(
      (s: { setName: string }) => s.setName === "Standard Set"
    );
    expect(blackStd).toBeTruthy();
    expect(blueCore).toBeTruthy();
    expect(whiteStd).toBeTruthy();

    // Black Standard Set: 3 pcs * 300 = 900
    // Blue 1-2-1 Core Set: 4 pcs * 300 = 1200 (2 sets = 2400)
    // White Standard Set: 3 pcs * 320 = 960
    const invRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          sizeSetLines: [
            { sizeSetId: blackStd._id, color: "Black", setCount: 1 },
            { sizeSetId: blueCore._id, color: "Blue", setCount: 2 },
            { sizeSetId: whiteStd._id, color: "White", setCount: 1 },
          ],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    expect(invBody.invoice.totalSetCount).toBe(4);
    expect(invBody.invoice.totalPieces).toBe(14); // 3 + 8 + 3
    expect(invBody.invoice.grossAmountPaise).toBe(426000); // 900 + 2400 + 960 = ₹4,260
    expect(invBody.invoice.sizeSetLines[0].category).toBe("CASUAL");

    const blueL = await ProductVariant.findOne({
      productStyleId: createdBody.product._id,
      color: "Blue",
      size: "L",
    }).lean();
    const whiteM = await ProductVariant.findOne({
      productStyleId: createdBody.product._id,
      color: "White",
      size: "M",
    }).lean();
    expect(blueL?.currentStock).toBe(6); // 10 - (2 sets * 2 L)
    expect(whiteM?.currentStock).toBe(9); // 10 - (1 set * 1 M)
  });

  it("records invoice-linked product returns (restockable + damaged), updates stock & ledger, and blocks over-returns", async () => {
    const { admin, sizeSet, variants, customer } = await seedBillingContext();
    setSessionForUser(admin);

    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: false, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    // Sell 1 complete set (S:300, M:320, L:340, XL:360, XXL:380 => ₹1,700) on CREDIT
    const invRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 1 }],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    const invoiceId = invBody.invoice._id;

    // Check returnable items before return
    const returnableBeforeRes = await salesReturnableGet(
      new NextRequest(
        `http://localhost/api/sales-returns/returnable?salesInvoiceId=${invoiceId}`
      )
    );
    expect(returnableBeforeRes.status).toBe(200);
    const returnableBefore = await returnableBeforeRes.json();
    const itemM = returnableBefore.items.find(
      (i: { productVariantId: string }) =>
        i.productVariantId === variants.M._id.toString()
    );
    expect(itemM.soldQty).toBe(1);
    expect(itemM.returnableQty).toBe(1);
    expect(itemM.ratePerPiecePaise).toBe(32000);

    // Return M (restockable, ₹320) and L (damaged/defective, ₹340) against invoice
    const retRes = await salesReturnsPost(
      new Request("http://localhost/api/sales-returns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          salesInvoiceId: invoiceId,
          returnDate: "2026-12-11",
          refundMode: "ADJUST_BALANCE",
          reason: "Size M exchange and L stitching defect",
          items: [
            {
              productVariantId: variants.M._id.toString(),
              returnedQty: 1,
              restockable: true,
            },
            {
              productVariantId: variants.L._id.toString(),
              returnedQty: 1,
              restockable: false,
            },
          ],
        }),
      })
    );
    expect(retRes.status).toBe(201);
    const retBody = await retRes.json();
    expect(retBody.salesReturn.returnNumber).toMatch(/^SRN-/);
    expect(retBody.salesReturn.totalReturnedPieces).toBe(2);
    expect(retBody.salesReturn.totalReturnPaise).toBe(66000); // 320 + 340 = ₹660
    expect(retBody.customer.totalReturnedPaise).toBe(66000);
    expect(retBody.customer.outstandingBalancePaise).toBe(604000); // 5000 opening + 1700 inv - 660 return = ₹6,040

    // Verify M restocked (30 -> 29 after sale -> 30 after return), L stayed at 14 (defective bucket only)
    const freshM = await ProductVariant.findById(variants.M._id).lean();
    const freshL = await ProductVariant.findById(variants.L._id).lean();
    expect(freshM?.currentStock).toBe(30);
    expect(freshL?.currentStock).toBe(14);

    // Verify DEFECTIVE stock movement was written for L
    const defectiveMove = await StockMovement.findOne({
      referenceId: retBody.salesReturn._id,
      productVariantId: variants.L._id,
    }).lean();
    expect(defectiveMove?.stockBucket).toBe("DEFECTIVE");
    expect(defectiveMove?.quantityDelta).toBe(1);

    // Verify invoice balance & returnedAmountPaise updated
    const freshInv = await SalesInvoice.findById(invoiceId).lean();
    expect(freshInv?.returnedAmountPaise).toBe(66000);
    expect(freshInv?.balanceDuePaise).toBe(104000);
    expect(freshInv?.paymentStatus).toBe("PARTIAL");

    // Verify return list endpoint includes SRN
    const listRes = await salesReturnsGet(
      new NextRequest(
        `http://localhost/api/sales-returns?customerId=${customer._id.toString()}`
      )
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.returns).toHaveLength(1);
    expect(listBody.summary.totalReturnPaise).toBe(66000);

    // Over-return M again must be blocked cleanly (400)
    const overRes = await salesReturnsPost(
      new Request("http://localhost/api/sales-returns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          salesInvoiceId: invoiceId,
          returnDate: "2026-12-11",
          refundMode: "ADJUST_BALANCE",
          reason: "Duplicate return attempt",
          items: [
            {
              productVariantId: variants.M._id.toString(),
              returnedQty: 1,
              restockable: true,
            },
          ],
        }),
      })
    );
    expect(overRes.status).toBe(400);
  });

  it("supports direct product return with immediate cash refund without reducing credit balance twice", async () => {
    const { admin, variants, customer } = await seedBillingContext();
    setSessionForUser(admin);

    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: false, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    const retRes = await salesReturnsPost(
      new Request("http://localhost/api/sales-returns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          returnDate: "2026-12-11",
          refundMode: "CASH",
          reason: "Direct cash refund return for 2 pcs size S",
          items: [
            {
              productVariantId: variants.S._id.toString(),
              returnedQty: 2,
              restockable: true,
            },
          ],
        }),
      })
    );
    expect(retRes.status).toBe(201);
    const retBody = await retRes.json();
    expect(retBody.salesReturn.totalReturnPaise).toBe(60000); // 2 * 300 = ₹600
    expect(retBody.customer.totalReturnedPaise).toBe(60000);
    // Cash refund already paid back -> opening balance 500000 stays unchanged
    expect(retBody.customer.outstandingBalancePaise).toBe(500000);

    const freshS = await ProductVariant.findById(variants.S._id).lean();
    expect(freshS?.currentStock).toBe(22); // 20 + 2 restocked
  });

  it("restores an issued bill from invoice history, restocks all variants, reverses receipt & ledger, and guards RBAC", async () => {
    const { admin, staff, sizeSet, variants, customer } =
      await seedBillingContext();
    setSessionForUser(admin);

    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: false, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    // Create a paid 2-set invoice (₹3,400, 10 shirts deducted: S/M/L/XL/XXL -2 each)
    const invRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 2 }],
          paymentMode: "CASH",
          amountReceived: 3400,
        }),
      })
    );
    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    const invoiceId = invBody.invoice._id;
    const receiptId = invBody.paymentReceipt._id;

    // Staff without financial:modify cannot restore a posted invoice
    setSessionForUser(staff);
    const forbiddenRes = await billingInvoiceRestorePost(
      new NextRequest(
        `http://localhost/api/billing/invoices/${invoiceId}/restore`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "Staff check" }),
        }
      ),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // Admin restores the bill -> stock restored, receipt reversed, customer ledger clean
    setSessionForUser(admin);
    const restoreRes = await billingInvoiceRestorePost(
      new NextRequest(
        `http://localhost/api/billing/invoices/${invoiceId}/restore`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "Testing bill restored" }),
        }
      ),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(restoreRes.status).toBe(200);
    const restoreBody = await restoreRes.json();
    expect(restoreBody.invoice.status).toBe("CANCELLED");
    expect(restoreBody.restoredPieces).toBe(10);
    expect(restoreBody.reversedReceipts).toHaveLength(1);
    expect(restoreBody.customer.totalInvoicedPaise).toBe(0);
    expect(restoreBody.customer.totalPaidPaise).toBe(0);
    expect(restoreBody.customer.outstandingBalancePaise).toBe(500000);

    const freshM = await ProductVariant.findById(variants.M._id).lean();
    expect(freshM?.currentStock).toBe(30); // Back to original 30 after 30 -> 28 -> 30

    const freshReceipt = await PaymentReceipt.findById(receiptId).lean();
    expect(freshReceipt?.status).toBe("REVERSED");

    // Duplicate restore must fail cleanly (400)
    const secondRes = await billingInvoiceRestorePost(
      new NextRequest(
        `http://localhost/api/billing/invoices/${invoiceId}/restore`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "Duplicate attempt" }),
        }
      ),
      { params: Promise.resolve({ id: invoiceId }) }
    );
    expect(secondRes.status).toBe(400);
  });

  it("FIX 2: reuses newly created customer after failed invoice POST without creating duplicates and matches formatted phone numbers", async () => {
    const { admin, sizeSet } = await seedBillingContext();
    setSessionForUser(admin);

    const uniquePhone = "9822011223";
    expect(normalizePhoneForMatch(`+91 ${uniquePhone.slice(0, 5)}-${uniquePhone.slice(5)}`)).toBe(
      uniquePhone
    );

    // 1. Simulate inline New Customer creation before posting invoice
    const custRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Retry Safe Menswear",
          phone: uniquePhone,
          address: "Station Road",
          village: "Tasgaon",
          city: "Tasgaon",
          stateCode: "27",
        }),
      })
    );
    expect(custRes.status).toBe(201);
    const createdCust = (await custRes.json()).customer;

    // 2. First invoice attempt fails (e.g. insufficient stock: 99 sets exceeds 15 L pcs)
    const failRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: createdCust._id,
          invoiceDate: "2026-12-11",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 99 }],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(failRes.status).toBe(400);

    // 3. Retry reuses the same customerId -> succeeds without creating a second Customer document
    const retryRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: createdCust._id,
          invoiceDate: "2026-12-11",
          sizeSetLines: [{ sizeSetId: sizeSet._id.toString(), setCount: 1 }],
          paymentMode: "CREDIT",
          amountReceived: 0,
        }),
      })
    );
    expect(retryRes.status).toBe(201);
    const retryBody = await retryRes.json();
    expect(retryBody.invoice.customerId).toBe(createdCust._id);

    const matchingCustomers = await Customer.find({ phone: uniquePhone }).lean();
    expect(matchingCustomers).toHaveLength(1);
  });

  it("FIX 3: guarantees screen Grand Total (Payable) equals printed invoice Grand Total with non-zero round-off", async () => {
    const { admin, customer, sizeSet, variants } = await seedBillingContext();
    setSessionForUser(admin);

    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { gstEnabled: true, taxMode: "EXCLUSIVE", roundOffEnabled: true } }
    );

    // Pick 1 loose L shirt (₹340) + ₹13 fixed discount -> net ₹327 -> 5% GST = ₹16.35 -> exact ₹343.35 -> roundOff -₹0.35 -> ₹343.00
    const looseL = variants.L;
    const screenCalc = calculateWholesaleInvoicePaise({
      gstEnabled: true,
      taxMode: "EXCLUSIVE",
      roundOffEnabled: true,
      isInterState: false,
      sizeSetLines: [],
      looseLines: [
        {
          productVariantId: looseL._id.toString(),
          productStyleId: looseL.productStyleId.toString(),
          sku: looseL.sku,
          styleCode: "LN001",
          productName: "Linen Shirt",
          color: looseL.color,
          size: looseL.size,
          quantity: 1,
          ratePerPiecePaise: looseL.wholesaleRatePaise,
          costPerPiecePaise: looseL.costPricePaise,
          gstRate: 5,
          discountType: "FIXED",
          discountValue: 13,
        },
      ],
      billDiscountType: "NONE",
      billDiscountValue: 0,
    });

    expect(screenCalc.roundOffPaise).not.toBe(0);
    expect(screenCalc.exactTotalPaise + screenCalc.roundOffPaise).toBe(
      screenCalc.grandTotalPaise
    );

    const invRes = await billingInvoicesPost(
      new Request("http://localhost/api/billing/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: customer._id.toString(),
          invoiceDate: "2026-12-11",
          sizeSetLines: [],
          looseLines: [
            {
              productVariantId: looseL._id.toString(),
              quantity: 1,
              gstRate: 5,
              discountType: "FIXED",
              discountValue: 13,
            },
          ],
          paymentMode: "CASH",
          amountReceived: screenCalc.grandTotalPaise / 100,
        }),
      })
    );
    expect(invRes.status).toBe(201);
    const inv = (await invRes.json()).invoice;

    expect(inv.subtotalTaxablePaise + inv.totalGstPaise).toBe(
      screenCalc.exactTotalPaise
    );
    expect(inv.roundOffPaise).toBe(screenCalc.roundOffPaise);
    expect(inv.grandTotalPaise).toBe(screenCalc.grandTotalPaise);

    // Verify unused sizeSet doesn't trigger unused warning while still checking inclusive round-off
    expect(sizeSet.setName).toBeTruthy();
  });

  it("FIX 6: merges same-product set lines with unequal prorated fixed discounts into one colour-free print row", () => {
    const merged = mergePrintSetLines([
      {
        sizeSetId: "ss-blk",
        setCode: "STD5",
        productStyleId: "style-1",
        styleCode: "C O PLANE",
        productName: "Cotton Oxford plane",
        category: "Formal Shirts",
        hsnCode: "6205",
        color: "Black",
        setName: "Standard Set",
        setCount: 1,
        piecesPerSet: 3,
        totalPieces: 3,
        setRatePaise: 93000,
        grossAmountPaise: 93000,
        lineDiscountPaise: 3333, // 358 bps
        discountPaise: 3333,
        gstRate: 5,
        taxableAmountPaise: 89667,
        cgstPaise: 2242,
        sgstPaise: 2242,
        igstPaise: 0,
        lineTotalPaise: 94151,
        variantBreakdown: [
          {
            productVariantId: "v1",
            sku: "C-BLK-M",
            size: "M",
            qtyPerSet: 1,
            totalQty: 1,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
          {
            productVariantId: "v2",
            sku: "C-BLK-L",
            size: "L",
            qtyPerSet: 1,
            totalQty: 1,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
          {
            productVariantId: "v3",
            sku: "C-BLK-XL",
            size: "XL",
            qtyPerSet: 1,
            totalQty: 1,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
        ],
      },
      {
        sizeSetId: "ss-wht",
        setCode: "STD5",
        productStyleId: "style-1",
        styleCode: "C O PLANE",
        productName: "Cotton Oxford plane",
        category: "Formal Shirts",
        hsnCode: "6205",
        color: "White",
        setName: "Standard Set",
        setCount: 2,
        piecesPerSet: 3,
        totalPieces: 6,
        setRatePaise: 93000,
        grossAmountPaise: 186000,
        lineDiscountPaise: 6667, // 358 bps vs 359 bps if prorated across unequal rates
        discountPaise: 6667,
        gstRate: 5,
        taxableAmountPaise: 179333,
        cgstPaise: 4483,
        sgstPaise: 4484,
        igstPaise: 0,
        lineTotalPaise: 188300,
        variantBreakdown: [
          {
            productVariantId: "v4",
            sku: "C-WHT-M",
            size: "M",
            qtyPerSet: 1,
            totalQty: 2,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
          {
            productVariantId: "v5",
            sku: "C-WHT-L",
            size: "L",
            qtyPerSet: 1,
            totalQty: 2,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
          {
            productVariantId: "v6",
            sku: "C-WHT-XL",
            size: "XL",
            qtyPerSet: 1,
            totalQty: 2,
            ratePerPiecePaise: 31000,
            costPerPiecePaise: 20000,
          },
        ],
      },
      {
        sizeSetId: "ss-blu-diff",
        setCode: "STD6",
        productStyleId: "style-1",
        styleCode: "C O PLANE",
        productName: "Cotton Oxford plane",
        category: "Formal Shirts",
        hsnCode: "6205",
        color: "Blue",
        setName: "Standard Set",
        setCount: 1,
        piecesPerSet: 3,
        totalPieces: 3,
        setRatePaise: 96000, // Different set rate -> stays separate row
        grossAmountPaise: 96000,
        lineDiscountPaise: 0,
        discountPaise: 0,
        gstRate: 5,
        taxableAmountPaise: 96000,
        cgstPaise: 2400,
        sgstPaise: 2400,
        igstPaise: 0,
        lineTotalPaise: 100800,
        variantBreakdown: [
          {
            productVariantId: "v7",
            sku: "C-BLU-M",
            size: "M",
            qtyPerSet: 1,
            totalQty: 1,
            ratePerPiecePaise: 32000,
            costPerPiecePaise: 20000,
          },
        ],
      },
    ]);

    expect(merged).toHaveLength(2);
    const first = merged[0];
    expect(first.color).toBe("");
    expect(first.setCount).toBe(3);
    expect(first.totalPieces).toBe(9);
    expect(first.grossAmountPaise).toBe(279000);
    expect(first.lineDiscountPaise).toBe(10000);
    expect(first.discountPaise).toBe(10000);
    expect(first.lineTotalPaise).toBe(282451);
    expect(first.variantBreakdown.map((v) => `${v.size}:${v.totalQty}`)).toEqual([
      "M:3",
      "L:3",
      "XL:3",
    ]);
    expect(merged[1].setRatePaise).toBe(96000);
  });

  it("FIX 6 (different FIXED rounding): merges two colours of the same set into one row with summed qty, discount, total, and derived discount %", () => {
    const blackLine = {
      sizeSetId: "ss-blk",
      setCode: "STD3",
      productStyleId: "style-ox",
      styleCode: "C O PLANE",
      productName: "Cotton Oxford plane",
      category: "Shirts",
      hsnCode: "6205",
      color: "Black",
      setName: "Standard Set",
      setCount: 1,
      piecesPerSet: 3,
      totalPieces: 3,
      setRatePaise: 93000,
      grossAmountPaise: 93000,
      lineDiscountPaise: 3300, // 355 bps (3.5%)
      discountPaise: 3300,
      gstRate: 5,
      taxableAmountPaise: 89700,
      cgstPaise: 2242,
      sgstPaise: 2243,
      igstPaise: 0,
      lineTotalPaise: 94185,
      variantBreakdown: [
        {
          productVariantId: "v-blk-m",
          sku: "C-BLK-M",
          size: "M",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
        {
          productVariantId: "v-blk-l",
          sku: "C-BLK-L",
          size: "L",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
        {
          productVariantId: "v-blk-xl",
          sku: "C-BLK-XL",
          size: "XL",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
      ],
    };

    const whiteLine = {
      sizeSetId: "ss-wht",
      setCode: "STD3",
      productStyleId: "style-ox",
      styleCode: "C O PLANE",
      productName: "Cotton Oxford plane",
      category: "Shirts",
      hsnCode: "6205",
      color: "White",
      setName: "Standard Set",
      setCount: 1,
      piecesPerSet: 3,
      totalPieces: 3,
      setRatePaise: 93000,
      grossAmountPaise: 93000,
      lineDiscountPaise: 3400, // 366 bps (3.7%) — different FIXED-discount rounding vs Black
      discountPaise: 3400,
      gstRate: 5,
      taxableAmountPaise: 89600,
      cgstPaise: 2240,
      sgstPaise: 2240,
      igstPaise: 0,
      lineTotalPaise: 94080,
      variantBreakdown: [
        {
          productVariantId: "v-wht-m",
          sku: "C-WHT-M",
          size: "M",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
        {
          productVariantId: "v-wht-l",
          sku: "C-WHT-L",
          size: "L",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
        {
          productVariantId: "v-wht-xl",
          sku: "C-WHT-XL",
          size: "XL",
          qtyPerSet: 1,
          totalQty: 1,
          ratePerPiecePaise: 31000,
          costPerPiecePaise: 20000,
        },
      ],
    };

    const merged = mergePrintSetLines([blackLine, whiteLine]);

    expect(merged).toHaveLength(1);
    const row = merged[0];
    expect(row.color).toBe("");
    expect(row.setCount).toBe(blackLine.setCount + whiteLine.setCount);
    expect(row.totalPieces).toBe(blackLine.totalPieces + whiteLine.totalPieces);
    expect(row.grossAmountPaise).toBe(
      blackLine.grossAmountPaise + whiteLine.grossAmountPaise
    );
    expect(row.lineDiscountPaise).toBe(
      blackLine.lineDiscountPaise + whiteLine.lineDiscountPaise
    );
    expect(row.discountPaise).toBe(
      blackLine.discountPaise + whiteLine.discountPaise
    );
    expect(row.lineTotalPaise).toBe(
      blackLine.lineTotalPaise + whiteLine.lineTotalPaise
    );

    // Printed discount % in classicRows is derived from summed discount / summed gross (3.6%), not Black's 3.5%
    const derivedDiscPct = `${(((row.lineDiscountPaise ?? 0) * 100) / row.grossAmountPaise).toFixed(1).replace(/\.0$/, "")}%`;
    expect(derivedDiscPct).toBe("3.6%");
  });

  it("computes direct-download PDF filenames and page layouts for all print formats", () => {
    expect(buildInvoicePdfFilename("VFL-2026-0011", "Viraj & Sons")).toBe(
      "VFL-2026-0011_Viraj_Sons.pdf"
    );
    expect(buildInvoicePdfFilename("VFL-2026-0012", "")).toBe(
      "VFL-2026-0012.pdf"
    );

    // Classic & A4 single-page invoice fits cleanly inside A4 (210x297mm)
    const classicSingle = computePdfPageLayout("CLASSIC", 1588, 2246);
    expect(classicSingle.pageWidthMm).toBe(210);
    expect(classicSingle.pageHeightMm).toBe(297);
    expect(classicSingle.slices).toHaveLength(1);
    expect(classicSingle.slices[0].destHeightMm).toBeLessThanOrEqual(
      classicSingle.contentHeightMm
    );

    // Tall A5 invoice paginates into multiple A5 (148x210mm) slices covering full height
    const a5Multi = computePdfPageLayout("A5", 1120, 4200);
    expect(a5Multi.pageWidthMm).toBe(148);
    expect(a5Multi.pageHeightMm).toBe(210);
    expect(a5Multi.slices.length).toBeGreaterThan(1);
    expect(
      a5Multi.slices.reduce((sum, slice) => sum + slice.sourceHeightPx, 0)
    ).toBe(4200);

    // 80mm thermal receipt uses an 80mm single continuous page
    const thermal = computePdfPageLayout("THERMAL_80", 604, 1800);
    expect(thermal.pageWidthMm).toBe(80);
    expect(thermal.pageHeightMm).toBeGreaterThan(200);
    expect(thermal.slices).toHaveLength(1);
  });
});
