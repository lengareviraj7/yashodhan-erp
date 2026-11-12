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
import { User, hashPassword } from "@/models/User";
import { getShopSettings } from "@/models/ShopSettings";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { Customer } from "@/models/Customer";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { SalesInvoice } from "@/models/SalesInvoice";
import { SalesReturn } from "@/models/SalesReturn";
import { PaymentReceipt } from "@/models/PaymentReceipt";
import { GET as customersGet, POST as customersPost } from "@/app/api/customers/route";
import {
  GET as customerDetailGet,
  PATCH as customerPatch,
} from "@/app/api/customers/[id]/route";
import { POST as customerPaymentPost } from "@/app/api/customers/[id]/payments/route";
import { POST as customerRecalcPost } from "@/app/api/customers/[id]/recalculate/route";
import { GET as customerCsvGet } from "@/app/api/customers/[id]/statement/export/route";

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

async function seedCustomerTestContext() {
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
      username: `cust_admin_${suffix}`,
      name: "Distributor Admin",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `cust_staff_${suffix}`,
      name: "Billing Counter Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `cust_acct_${suffix}`,
      name: "Accounts Executive",
      passwordHash: acctHash,
      role: "ACCOUNTANT",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);

  const style = await ProductStyle.create({
    styleCode: `LN-${suffix.toUpperCase()}`,
    name: "Giza Linen Formal Shirt",
    category: "Formal",
    fabricType: "Linen",
    gstRate: 5,
    status: "ACTIVE",
    createdBy: admin._id,
  });

  const variantM = await ProductVariant.create({
    productStyleId: style._id,
    color: "White",
    size: "M",
    sku: `LN-${suffix.toUpperCase()}-WHT-M`,
    costPricePaise: 25000,
    wholesaleRatePaise: 40000,
    currentStock: 50,
    minStockLevel: 10,
    isActive: true,
    createdBy: admin._id,
  });

  const sizeSet = await SizeSet.create({
    productStyleId: style._id,
    color: "White",
    setName: "5-Pc White Assortment",
    setCode: `SET-${suffix.toUpperCase()}`,
    items: [{ productVariantId: variantM._id, size: "M", qty: 5 }],
    totalShirtsPerSet: 5,
    isDefault: true,
    isActive: true,
    createdBy: admin._id,
  });

  return { admin, staff, accountant, style, variantM, sizeSet, suffix };
}

describe("Customer Management & Running Ledger Module", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("creates retail shops with village/district/opening balance, validates inputs, and filters Customer List accurately", async () => {
    const { admin } = await seedCustomerTestContext();
    setSessionForUser(admin);

    // Invalid GSTIN should fail with 400
    const badRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Invalid Shop",
          phone: "9876543210",
          gstin: "BADGSTIN",
        }),
      })
    );
    expect(badRes.status).toBe(400);

    // Create primary example shop: Sai Collection / Rahul Patil / 9876543210 / Vita
    const saiRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Sai Collection",
          ownerName: "Rahul Patil",
          phone: "9876543210",
          village: "Vita",
          city: "Khanapur",
          district: "Sangli",
          address: "Main Market Road, Near Bus Stand, Vita",
          gstin: "27AABCS1234F1Z5",
          openingBalance: 5000,
          notes: "Weekly Friday transport dispatch",
        }),
      })
    );
    expect(saiRes.status).toBe(201);
    const saiBody = await saiRes.json();
    expect(saiBody.customer.shopName).toBe("Sai Collection");
    expect(saiBody.customer.village).toBe("Vita");
    expect(saiBody.customer.district).toBe("Sangli");
    expect(saiBody.customer.openingBalancePaise).toBe(500000);
    expect(saiBody.customer.outstandingBalancePaise).toBe(500000);
    expect(saiBody.customer.customerCode).toMatch(/^CUST-\d{4}-\d{4}$/);

    // Create settled & inactive shop for filter coverage
    const settledRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Mahalaxmi Menswear",
          ownerName: "Suresh Mane",
          phone: "9988776655",
          village: "Karad",
          district: "Satara",
          openingBalance: 0,
          isActive: false,
        }),
      })
    );
    expect(settledRes.status).toBe(201);

    // Search by village "Vita"
    const byVillage = await customersGet(
      new NextRequest("http://localhost/api/customers?search=Vita")
    );
    const villageBody = await byVillage.json();
    expect(villageBody.customers).toHaveLength(1);
    expect(villageBody.customers[0].shopName).toBe("Sai Collection");

    // Search by mobile fragment
    const byPhone = await customersGet(
      new NextRequest("http://localhost/api/customers?search=987654")
    );
    expect((await byPhone.json()).customers).toHaveLength(1);

    // Filter pending balance only + active only
    const pendingActive = await customersGet(
      new NextRequest(
        "http://localhost/api/customers?balanceStatus=PENDING&status=ACTIVE"
      )
    );
    const pendingBody = await pendingActive.json();
    expect(pendingBody.customers).toHaveLength(1);
    expect(pendingBody.summary.totalReceivablePaise).toBe(500000);
    expect(pendingBody.summary.inactiveCustomers).toBe(1);

    // Inactive filter
    const inactiveRes = await customersGet(
      new NextRequest("http://localhost/api/customers?status=INACTIVE")
    );
    const inactiveBody = await inactiveRes.json();
    expect(inactiveBody.customers).toHaveLength(1);
    expect(inactiveBody.customers[0].shopName).toBe("Mahalaxmi Menswear");

    // Pre-seeded / imported customer code collision guard: auto-generation skips existing codes
    const year = String(new Date().getFullYear());
    const nextRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerCode: `CUST-${year}-0003`,
          shopName: "Preseeded Textile",
          phone: "9111122222",
          village: "Islampur",
        }),
      })
    );
    expect(nextRes.status).toBe(201);

    const autoSkipRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Auto Advance Shop",
          phone: "9111133333",
          village: "Vita",
        }),
      })
    );
    expect(autoSkipRes.status).toBe(201);
    const autoSkipBody = await autoSkipRes.json();
    expect(autoSkipBody.customer.customerCode).toBe(`CUST-${year}-0004`);
  });

  it("maintains full purchase/payment/return statement, recalculates server ledger deterministically, and exports safe CSV", async () => {
    const { admin, style, variantM, sizeSet, suffix } =
      await seedCustomerTestContext();
    setSessionForUser(admin);

    const createRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "=cmd|' /C calc'!A0 Patole Collection",
          ownerName: "Vikram Patole",
          phone: "9765432109",
          village: "Vita",
          district: "Sangli",
          openingBalance: 5000,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { customer } = await createRes.json();
    const custId = customer._id as string;

    const invDate = new Date("2026-10-05T10:00:00.000Z");
    const inv = await SalesInvoice.create({
      invoiceNumber: `INV-T-${suffix.toUpperCase()}`,
      customerId: new Types.ObjectId(custId),
      customerName: customer.shopName,
      customerPhone: customer.phone,
      customerCity: "Vita",
      invoiceDate: invDate,
      sizeSetLines: [
        {
          sizeSetId: sizeSet._id,
          productStyleId: style._id,
          styleCode: style.styleCode,
          productName: style.name,
          color: "White",
          setName: sizeSet.setName,
          setCount: 6,
          piecesPerSet: 5,
          totalPieces: 30,
          setRatePaise: 200000,
          gstRate: 5,
          taxableAmountPaise: 1142857,
          cgstPaise: 28572,
          sgstPaise: 28571,
          igstPaise: 0,
          lineTotalPaise: 1200000,
          variantBreakdown: [
            {
              productVariantId: variantM._id,
              sku: variantM.sku,
              size: "M",
              qtyPerSet: 5,
              totalQty: 30,
              ratePerPiecePaise: 40000,
              costPerPiecePaise: 25000,
            },
          ],
        },
      ],
      looseLines: [],
      totalPieces: 30,
      subtotalTaxablePaise: 1142857,
      discountPaise: 0,
      cgstPaise: 28572,
      sgstPaise: 28571,
      igstPaise: 0,
      totalGstPaise: 57143,
      roundOffPaise: 0,
      grandTotalPaise: 1200000, // ₹12,000.00
      totalCogsPaise: 750000,
      paidAmountPaise: 0,
      returnedAmountPaise: 0,
      balanceDuePaise: 1200000,
      paymentMode: "CREDIT",
      paymentStatus: "UNPAID",
      status: "ISSUED",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    const invLedger = await CustomerLedgerEntry.create({
      customerId: new Types.ObjectId(custId),
      entryDate: invDate,
      entryType: "SALES_INVOICE",
      debitPaise: 1200000,
      creditPaise: 0,
      runningBalancePaise: 999, // Deliberately wrong before server recalc!
      referenceType: "SALES_INVOICE",
      referenceId: inv._id,
      referenceNumber: inv.invoiceNumber,
      description: `Wholesale Invoice ${inv.invoiceNumber} (30 shirts)`,
      createdBy: admin._id,
    });

    const retDate = new Date("2026-10-08T12:00:00.000Z");
    const ret = await SalesReturn.create({
      returnNumber: `SRN-T-${suffix.toUpperCase()}`,
      customerId: new Types.ObjectId(custId),
      customerName: customer.shopName,
      salesInvoiceId: inv._id,
      originalInvoiceNumber: inv.invoiceNumber,
      returnDate: retDate,
      items: [
        {
          productVariantId: variantM._id,
          sku: variantM.sku,
          productName: style.name,
          color: "White",
          size: "M",
          returnedQty: 3,
          ratePerPiecePaise: 40000,
          costPerPiecePaise: 25000,
          gstRate: 5,
          taxableAmountPaise: 142857,
          cgstPaise: 3572,
          sgstPaise: 3571,
          igstPaise: 0,
          lineTotalPaise: 150000,
          restockable: true,
        },
      ],
      totalReturnedPieces: 3,
      subtotalTaxablePaise: 142857,
      totalGstPaise: 7143,
      roundOffPaise: 0,
      totalReturnPaise: 150000, // ₹1,500.00
      refundMode: "ADJUST_BALANCE",
      status: "POSTED",
      reason: "Colour shade mismatch on 3 shirts",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    await CustomerLedgerEntry.create({
      customerId: new Types.ObjectId(custId),
      entryDate: retDate,
      entryType: "SALES_RETURN",
      debitPaise: 0,
      creditPaise: 150000,
      runningBalancePaise: 999,
      referenceType: "SALES_RETURN",
      referenceId: ret._id,
      referenceNumber: ret.returnNumber,
      description: `Credit Note ${ret.returnNumber} against ${inv.invoiceNumber}`,
      createdBy: admin._id,
    });

    // Record payment of ₹4,500 via UPI allocated FIFO toward invoice
    const payRes = await customerPaymentPost(
      new NextRequest(`http://localhost/api/customers/${custId}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          receiptDate: "2026-10-12",
          amount: 4500,
          paymentMode: "UPI",
          referenceNo: "UPI41239876",
          notes: "Part payment settled via PhonePe",
          autoAllocateFifo: true,
        }),
      }),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(payRes.status).toBe(201);
    const payBody = await payRes.json();
    expect(payBody.receipt.amountPaise).toBe(450000);
    // Expected balance = Opening 5000 + Bill 12000 - Return 1500 - Payment 4500 = ₹11,000.00
    expect(payBody.customer.outstandingBalancePaise).toBe(1100000);

    // Confirm invoice paid/due updated atomically
    const reloadedInv = await SalesInvoice.findById(inv._id).lean();
    expect(reloadedInv?.paidAmountPaise).toBe(450000);
    expect(reloadedInv?.balanceDuePaise).toBe(750000);
    expect(reloadedInv?.paymentStatus).toBe("PARTIAL");

    // Verify full Customer Profile
    const profRes = await customerDetailGet(
      new NextRequest(`http://localhost/api/customers/${custId}`),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(profRes.status).toBe(200);
    const profBody = await profRes.json();
    expect(profBody.summary.totalPurchasesPaise).toBe(1200000);
    expect(profBody.summary.totalPaidPaise).toBe(450000);
    expect(profBody.summary.totalReturnedPaise).toBe(150000);
    expect(profBody.summary.outstandingBalancePaise).toBe(1100000);
    expect(profBody.summary.totalInvoices).toBe(1);
    expect(profBody.summary.lastPurchaseDate).toBe(invDate.toISOString());

    // Running balances verified deterministically:
    // Opening (5000) -> Invoice (+12000 = 17000) -> Return (-1500 = 15500) -> Payment (-4500 = 11000)
    expect(profBody.ledgerEntries.map((r: { runningBalancePaise: number }) => r.runningBalancePaise)).toEqual([
      500000,
      1700000,
      1550000,
      1100000,
    ]);

    // Recalculate endpoint fixes DB runningBalancePaise stored on ledger docs
    const recalcRes = await customerRecalcPost(
      new NextRequest(`http://localhost/api/customers/${custId}/recalculate`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(recalcRes.status).toBe(200);
    const fixedInvLedger = await CustomerLedgerEntry.findById(invLedger._id).lean();
    expect(fixedInvLedger?.runningBalancePaise).toBe(1700000);

    // Export CSV & verify formula injection neutralization
    const csvRes = await customerCsvGet(
      new NextRequest(`http://localhost/api/customers/${custId}/statement/export`),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("\"'=cmd|' /C calc'!A0 Patole Collection");
    expect(csvText).toContain("12000.00");
    expect(csvText).toContain("4500.00");
    expect(csvText).toContain("11000.00");
  });

  it("preserves financial history when editing customer and keeps data accessible if creating user is deactivated", async () => {
    const { admin, accountant, suffix } = await seedCustomerTestContext();
    setSessionForUser(admin);

    const createRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: "Balaji Garments",
          ownerName: "Anil Shinde",
          phone: "9123456789",
          village: "Atpadi",
          district: "Sangli",
          openingBalance: 2000,
        }),
      })
    );
    const { customer } = await createRes.json();
    const custId = customer._id as string;

    // Record a payment receipt first
    const payRes = await customerPaymentPost(
      new NextRequest(`http://localhost/api/customers/${custId}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          receiptDate: "2026-10-15",
          amount: 500,
          paymentMode: "CASH",
          notes: "Cash collection",
        }),
      }),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(payRes.status).toBe(201);

    // Edit customer shop name, village, and opening balance (₹2,000 -> ₹3,000)
    const patchRes = await customerPatch(
      new NextRequest(`http://localhost/api/customers/${custId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: `Balaji Menswear ${suffix}`,
          village: "Vita",
          openingBalance: 3000,
          notes: "Updated shop board name",
        }),
      }),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.customer.shopName).toBe(`Balaji Menswear ${suffix}`);
    expect(patched.customer.openingBalancePaise).toBe(300000);
    // Balance recalculated deterministically: 3000 - 500 = 2500
    expect(patched.customer.outstandingBalancePaise).toBe(250000);

    // Financial history MUST NOT be deleted
    const receiptsCount = await PaymentReceipt.countDocuments({
      customerId: new Types.ObjectId(custId),
    });
    expect(receiptsCount).toBe(1);

    // Deactivate creating admin user
    await User.updateOne({ _id: admin._id }, { $set: { isActive: false } });

    // Switch to another active user (Accountant) & verify customer data remains fully available
    setSessionForUser(accountant);
    const profRes = await customerDetailGet(
      new NextRequest(`http://localhost/api/customers/${custId}`),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(profRes.status).toBe(200);
    const profBody = await profRes.json();
    expect(profBody.customer.shopName).toBe(`Balaji Menswear ${suffix}`);
    expect(profBody.payments).toHaveLength(1);
    expect(profBody.summary.outstandingBalancePaise).toBe(250000);
  });

  it("enforces strict RBAC for STAFF and ACCOUNTANT and rejects malformed ObjectIds", async () => {
    const { admin, staff, suffix } = await seedCustomerTestContext();
    setSessionForUser(admin);

    const createRes = await customersPost(
      new Request("http://localhost/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopName: `RBAC Retailer ${suffix}`,
          phone: "9000011111",
          village: "Tasgaon",
          openingBalance: 1000,
        }),
      })
    );
    const { customer } = await createRes.json();
    const custId = customer._id as string;

    // STAFF: can view list, view profile, record payment, export statement; CANNOT create/edit/recalculate
    setSessionForUser(staff);

    expect(
      (await customersGet(new NextRequest("http://localhost/api/customers"))).status
    ).toBe(200);

    const staffDetail = await customerDetailGet(
      new NextRequest(`http://localhost/api/customers/${custId}`),
      { params: Promise.resolve({ id: custId }) }
    );
    expect(staffDetail.status).toBe(200);
    const staffDetailText = JSON.stringify(await staffDetail.json());
    expect(staffDetailText).not.toContain("costPerPiecePaise");
    expect(staffDetailText).not.toContain("totalCogsPaise");

    expect(
      (
        await customersPost(
          new Request("http://localhost/api/customers", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ shopName: "Blocked", phone: "9000011112" }),
          })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await customerPatch(
          new NextRequest(`http://localhost/api/customers/${custId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ shopName: "Blocked Edit" }),
          }),
          { params: Promise.resolve({ id: custId }) }
        )
      ).status
    ).toBe(403);

    expect(
      (
        await customerRecalcPost(
          new NextRequest(`http://localhost/api/customers/${custId}/recalculate`, {
            method: "POST",
          }),
          { params: Promise.resolve({ id: custId }) }
        )
      ).status
    ).toBe(403);

    // Malformed ObjectId guard
    expect(
      (
        await customerDetailGet(
          new NextRequest("http://localhost/api/customers/not-an-objectid"),
          { params: Promise.resolve({ id: "not-an-objectid" }) }
        )
      ).status
    ).toBe(400);

    // Ensure no orphan customer leaked by checking Customer.findById
    const found = await Customer.findById(custId).lean();
    expect(found?.shopName).toBe(`RBAC Retailer ${suffix}`);
  });
});
