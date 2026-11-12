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
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { RawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { Supplier } from "@/models/Supplier";
import { SupplierPayment } from "@/models/SupplierPayment";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { calculateFabricPurchaseSummaryPaise } from "@/lib/domain/product-pricing";
import {
  GET as rawMaterialsGet,
  POST as rawMaterialsPost,
} from "@/app/api/raw-materials/route";
import {
  GET as rawMaterialDetailGet,
  PATCH as rawMaterialPatch,
  DELETE as rawMaterialDelete,
} from "@/app/api/raw-materials/[id]/route";
import { POST as rawMaterialAdjustPost } from "@/app/api/raw-materials/[id]/adjust/route";
import {
  GET as purchasesGet,
  POST as purchasesPost,
} from "@/app/api/raw-purchases/route";
import { GET as purchaseDetailGet } from "@/app/api/raw-purchases/[id]/route";
import {
  GET as suppliersGet,
  POST as suppliersPost,
} from "@/app/api/suppliers/route";
import {
  GET as supplierDetailGet,
  PATCH as supplierPatch,
} from "@/app/api/suppliers/[id]/route";
import {
  GET as supplierPaymentsGet,
  POST as supplierPaymentsPost,
} from "@/app/api/suppliers/[id]/payments/route";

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

async function seedActors() {
  await dbConnect();
  const [adminHash, staffHash, acctHash] = await Promise.all([
    hashPassword("AdminPass@123"),
    hashPassword("StaffPass@123"),
    hashPassword("AcctPass@123"),
  ]);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const [admin, staff, accountant] = await Promise.all([
    User.create({
      username: `admin_${suffix}`,
      name: "Admin User",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `staff_${suffix}`,
      name: "Counter Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `acct_${suffix}`,
      name: "Accounts Lead",
      passwordHash: acctHash,
      role: "ACCOUNTANT",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);
  return { admin, staff, accountant };
}

describe("Milestone 5 — Raw Material Inventory, Fabric Purchase & Supplier Ledger", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("computes purchase summary accurately with prorated discount, GST, other charges & landed cost", () => {
    const summary = calculateFabricPurchaseSummaryPaise({
      items: [
        { quantity: 100, ratePerUnitPaise: 20000, gstRate: 5 }, // ₹20,000
      ],
      discountPaise: 100000, // ₹1,000
      otherChargesPaise: 50000, // ₹500
      isInterState: false,
    });

    expect(summary.itemsGrossPaise).toBe(2000000);
    expect(summary.discountPaise).toBe(100000);
    expect(summary.subtotalTaxablePaise).toBe(1900000); // ₹19,000
    expect(summary.totalGstPaise).toBe(95000); // 5% of 19,000 = ₹950
    expect(summary.otherChargesPaise).toBe(50000); // ₹500
    expect(summary.grandTotalPaise).toBe(2045000); // ₹20,450
    // Landed cost excl. GST: ₹19,000 + ₹500 freight = ₹19,500 => ₹195/m
    expect(summary.lines[0].landedCostTotalPaise).toBe(1950000);
    expect(summary.lines[0].landedUnitCostPaise).toBe(19500);

    expect(() =>
      calculateFabricPurchaseSummaryPaise({
        items: [{ quantity: 10, ratePerUnitPaise: 10000, gstRate: 5 }],
        discountPaise: 200000,
        otherChargesPaise: 0,
        isInterState: false,
      })
    ).toThrow(/discount cannot exceed/i);
  });

  it("creates raw material with METER default & openingStock, blocks silent stock/cost mutation on PATCH", async () => {
    const { admin } = await seedActors();
    setSessionForUser(admin);

    const createReq = new Request("http://localhost/api/raw-materials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "FAB-OXF-SKY",
        name: "60s Oxford Cotton Sky Blue",
        materialType: "FABRIC",
        fabricType: "Oxford Cotton",
        color: "Sky Blue",
        openingStock: 50,
        avgCostPerUnit: 150,
        reorderLevel: 40,
        gstRate: 5,
      }),
    });

    const createRes = await rawMaterialsPost(createReq);
    expect(createRes.status).toBe(201);
    const { material } = await createRes.json();

    expect(material.unit).toBe("METER");
    expect(material.currentStock).toBe(50);
    expect(material.openingStockQty).toBe(50);
    expect(material.avgCostPerUnitPaise).toBe(15000);
    expect(material.valuationPaise).toBe(750000); // 50 * ₹150 = ₹7,500

    const movements = await StockMovement.find({
      rawMaterialId: material._id,
    }).lean();
    expect(movements).toHaveLength(1);
    expect(movements[0].movementType).toBe("OPENING_STOCK");
    expect(movements[0].quantityDelta).toBe(50);

    // Reject silent stock edit via PATCH
    const badStockPatch = new NextRequest(
      `http://localhost/api/raw-materials/${material._id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentStock: 500 }),
      }
    );
    const badStockRes = await rawMaterialPatch(badStockPatch, {
      params: Promise.resolve({ id: material._id }),
    });
    expect(badStockRes.status).toBe(400);

    // Reject silent avgCost overwrite while currentStock > 0
    const badCostPatch = new NextRequest(
      `http://localhost/api/raw-materials/${material._id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avgCostPerUnit: 300 }),
      }
    );
    const badCostRes = await rawMaterialPatch(badCostPatch, {
      params: Promise.resolve({ id: material._id }),
    });
    expect(badCostRes.status).toBe(400);

    // Reject delete while stock > 0
    const badDeleteRes = await rawMaterialDelete(
      new NextRequest(`http://localhost/api/raw-materials/${material._id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: material._id }) }
    );
    expect(badDeleteRes.status).toBe(400);
  });

  it("handles end-to-end fabric purchase (discount + charges + partial payment) and separate supplier payment with zero double-counting", async () => {
    const { admin } = await seedActors();
    setSessionForUser(admin);
    await getShopSettings();
    await ShopSettings.updateOne(
      { key: "DEFAULT" },
      { $set: { stateCode: "27" } }
    );

    // 1. Create Fabric Material with 50m opening @ ₹150/m (₹7,500)
    const matRes = await rawMaterialsPost(
      new Request("http://localhost/api/raw-materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "FAB-LIN-WHT",
          name: "Pure Linen 60 Lea",
          fabricType: "Linen",
          color: "White",
          openingStock: 50,
          avgCostPerUnit: 150,
          reorderLevel: 30,
          gstRate: 5,
        }),
      })
    );
    const { material } = await matRes.json();

    // 2. Create Supplier with ₹2,000 opening balance
    const supRes = await suppliersPost(
      new Request("http://localhost/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bhiwandi Weaving Co",
          partyType: "FABRIC_SUPPLIER",
          contactPerson: "Mahesh Shah",
          phone: "9820011223",
          city: "Bhiwandi",
          address: "Gala 14, Powerloom Market",
          gstin: "27AABCB1234F1Z2",
          stateCode: "27",
          openingBalance: 2000,
          isActive: true,
        }),
      })
    );
    expect(supRes.status).toBe(201);
    const { supplier } = await supRes.json();
    expect(supplier.openingBalancePaise).toBe(200000);
    expect(supplier.outstandingPayablePaise).toBe(200000);

    // 3. Record Fabric Purchase: 100m @ ₹200 = ₹20,000 - ₹1,000 disc = ₹19,000 taxable + ₹950 GST + ₹500 freight = ₹20,450
    // Paid now = ₹10,000 via BANK_TRANSFER -> bill balance = ₹10,450
    const purRes = await purchasesPost(
      new Request("http://localhost/api/raw-purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: supplier._id,
          supplierInvoiceNo: "BWC-2026-44",
          purchaseDate: "2026-11-10",
          discount: 1000,
          otherCharges: 500,
          otherChargesLabel: "Tempo Freight",
          paymentMode: "BANK_TRANSFER",
          paymentReferenceNo: "UTR998811",
          paidAmount: 10000,
          notes: "Delivered to cutting floor",
          items: [
            {
              rawMaterialId: material._id,
              quantity: 100,
              ratePerUnit: 200,
              gstRate: 5,
            },
          ],
        }),
      })
    );
    expect(purRes.status).toBe(201);
    const { purchase } = await purRes.json();

    expect(purchase.subtotalTaxablePaise).toBe(1900000);
    expect(purchase.discountPaise).toBe(100000);
    expect(purchase.otherChargesPaise).toBe(50000);
    expect(purchase.totalGstPaise).toBe(95000);
    expect(purchase.grandTotalPaise).toBe(2045000); // ₹20,450
    expect(purchase.paidAmountPaise).toBe(1000000); // ₹10,000
    expect(purchase.balancePayablePaise).toBe(1045000); // ₹10,450
    expect(purchase.paymentStatus).toBe("PARTIAL");

    // Verify weighted avg cost: (50 * 15000 + 1950000) / 150 = 2700000 / 150 = 18000 paise (₹180.00/m)
    const updatedMat = await RawMaterial.findById(material._id).lean();
    expect(updatedMat?.currentStock).toBe(150);
    expect(updatedMat?.avgCostPerUnitPaise).toBe(18000);

    // Check supplier balance after purchase: ₹2,000 + ₹20,450 - ₹10,000 = ₹12,450 (1245000 paise)
    const supMid = await Supplier.findById(supplier._id).lean();
    expect(supMid?.totalBilledPaise).toBe(2045000);
    expect(supMid?.totalPaidPaise).toBe(1000000);
    expect(supMid?.outstandingPayablePaise).toBe(1245000);

    // Check payments & ledger count right after purchase (exactly 1 payment doc)
    expect(
      await SupplierPayment.countDocuments({ supplierId: supplier._id })
    ).toBe(1);
    expect(
      await SupplierLedgerEntry.countDocuments({ supplierId: supplier._id })
    ).toBe(3); // Opening + Purchase + Payment

    // 4. Reject over-allocating > bill remaining payable (₹10,450)
    const overPayRes = await supplierPaymentsPost(
      new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: "2026-11-11",
          amount: 15000,
          paymentMode: "UPI",
          allocations: [{ fabricPurchaseId: purchase._id, amount: 12000 }],
        }),
      }),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(overPayRes.status).toBe(400);

    // 5. Record exact remaining separate payment of ₹10,450 allocated to the purchase bill
    const sepPayRes = await supplierPaymentsPost(
      new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: "2026-11-11",
          amount: 10450,
          paymentMode: "UPI",
          referenceNo: "UPI554433",
          notes: "Cleared BWC-2026-44 bill",
          allocations: [{ fabricPurchaseId: purchase._id, amount: 10450 }],
        }),
      }),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(sepPayRes.status).toBe(201);
    const sepPayData = await sepPayRes.json();

    expect(sepPayData.payment.isAtPurchase).toBe(false);
    expect(sepPayData.supplier.totalBilledPaise).toBe(2045000);
    // Total paid = 10,000 + 10,450 = 20,450 -> NO double counting!
    expect(sepPayData.supplier.totalPaidPaise).toBe(2045000);
    // Remaining outstanding = ₹2,000 opening balance
    expect(sepPayData.supplier.outstandingPayablePaise).toBe(200000);

    // Bill is now PAID
    const freshBillRes = await purchaseDetailGet(
      new NextRequest(`http://localhost/api/raw-purchases/${purchase._id}`),
      { params: Promise.resolve({ id: purchase._id }) }
    );
    expect(freshBillRes.status).toBe(200);
    const freshBill = await freshBillRes.json();
    expect(freshBill.purchase.paymentStatus).toBe("PAID");
    expect(freshBill.purchase.balancePayablePaise).toBe(0);
    expect(freshBill.payments).toHaveLength(2);

    // Re-attempt paying already settled bill -> rejected cleanly (400)
    const doubleAllocRes = await supplierPaymentsPost(
      new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: "2026-11-12",
          amount: 500,
          paymentMode: "CASH",
          allocations: [{ fabricPurchaseId: purchase._id, amount: 500 }],
        }),
      }),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(doubleAllocRes.status).toBe(400);

    // 6. Test Stock Adjustment & Aggregated Raw Material Inventory columns
    const adjInRes = await rawMaterialAdjustPost(
      new NextRequest(`http://localhost/api/raw-materials/${material._id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adjustmentType: "ADJUSTMENT_IN",
          quantity: 15,
          unitCost: 180,
          notes: "Found extra half-roll in store",
        }),
      }),
      { params: Promise.resolve({ id: material._id }) }
    );
    expect(adjInRes.status).toBe(200);

    const adjOutRes = await rawMaterialAdjustPost(
      new NextRequest(`http://localhost/api/raw-materials/${material._id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adjustmentType: "ADJUSTMENT_OUT",
          quantity: 5,
          notes: "Damaged end-cut waste",
        }),
      }),
      { params: Promise.resolve({ id: material._id }) }
    );
    expect(adjOutRes.status).toBe(200);

    // Simulate a Job-Work Issue movement (-30m)
    await RawMaterial.updateOne({ _id: material._id }, { $inc: { currentStock: -30 } });
    await StockMovement.create({
      itemType: "RAW_MATERIAL",
      rawMaterialId: material._id,
      skuLabel: material.code,
      movementType: "JOB_ISSUE",
      quantityDelta: -30,
      balanceAfter: 130,
      unit: "METER",
      unitCostPaise: 18000,
      totalValuePaise: -540000,
      referenceType: "JOB_WORK_ORDER",
      referenceNumber: "JOB-2026-0001",
      notes: "Issued to stitching contractor",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    // Reject excessive deduction (-999m)
    const badAdjRes = await rawMaterialAdjustPost(
      new NextRequest(`http://localhost/api/raw-materials/${material._id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adjustmentType: "ADJUSTMENT_OUT",
          quantity: 999,
          notes: "Invalid deduction attempt",
        }),
      }),
      { params: Promise.resolve({ id: material._id }) }
    );
    expect(badAdjRes.status).toBe(400);

    // Verify hydrated inventory columns:
    // Opening = 50, Inward = 100, Issued = 30, Adjustments = +15 - 5 = +10, Available = 130
    const invDetailRes = await rawMaterialDetailGet(
      new NextRequest(`http://localhost/api/raw-materials/${material._id}`),
      { params: Promise.resolve({ id: material._id }) }
    );
    expect(invDetailRes.status).toBe(200);
    const invDetail = await invDetailRes.json();

    expect(invDetail.material.openingStockQty).toBe(50);
    expect(invDetail.material.totalInwardQty).toBe(100);
    expect(invDetail.material.totalIssuedQty).toBe(30);
    expect(invDetail.material.adjustmentsQty).toBe(10);
    expect(invDetail.material.currentStock).toBe(130);
    expect(invDetail.material.valuationPaise).toBe(130 * 18000);
    expect(invDetail.purchases).toHaveLength(1);
    expect(invDetail.movements).toHaveLength(5);

    // Verify unfiltered supplier ledger progression: Opening -> Purchase -> At-Purchase Payment -> Separate Payment
    const fullLedgerRes = await supplierDetailGet(
      new NextRequest(`http://localhost/api/suppliers/${supplier._id}`),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(fullLedgerRes.status).toBe(200);
    const fullLedgerData = await fullLedgerRes.json();
    expect(
      fullLedgerData.ledgerEntries.map(
        (e: { entryType: string; runningBalancePaise: number }) => ({
          type: e.entryType,
          bal: e.runningBalancePaise,
        })
      )
    ).toEqual([
      { type: "OPENING_BALANCE", bal: 200000 },
      { type: "FABRIC_PURCHASE", bal: 2245000 },
      { type: "SUPPLIER_PAYMENT", bal: 1245000 },
      { type: "SUPPLIER_PAYMENT", bal: 200000 },
    ]);

    // Verify supplier ledger detail endpoint + date range filter
    const ledgerRes = await supplierDetailGet(
      new NextRequest(
        `http://localhost/api/suppliers/${supplier._id}?from=2026-11-11&to=2026-11-11`
      ),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(ledgerRes.status).toBe(200);
    const ledgerData = await ledgerRes.json();
    expect(ledgerData.ledgerEntries).toHaveLength(1); // Only 2026-11-11 payment
    expect(ledgerData.ledgerEntries[0].entryType).toBe("SUPPLIER_PAYMENT");
    expect(ledgerData.openPurchases).toHaveLength(0); // All settled
    expect(ledgerData.supplier.outstandingPayablePaise).toBe(200000);

    // Verify FabricPurchase list date filter
    const purListRes = await purchasesGet(
      new NextRequest(
        "http://localhost/api/raw-purchases?from=2026-11-01&to=2026-11-10&paymentStatus=PAID"
      )
    );
    expect(purListRes.status).toBe(200);
    const purList = await purListRes.json();
    expect(purList.purchases).toHaveLength(1);
    expect(purList.purchases[0]._id).toBe(purchase._id);
  });

  it("enforces strict RBAC: STAFF receives 403 on all raw material, purchase, supplier & payment endpoints", async () => {
    const { admin, staff, accountant } = await seedActors();
    const fakeId = new Types.ObjectId().toString();

    // Seed one material + supplier as admin first
    setSessionForUser(admin);
    const matRes = await rawMaterialsPost(
      new Request("http://localhost/api/raw-materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "FAB-RBAC-01",
          name: "RBAC Cotton",
        }),
      })
    );
    const { material } = await matRes.json();

    const supRes = await suppliersPost(
      new Request("http://localhost/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "RBAC Supplier",
          partyType: "FABRIC_SUPPLIER",
        }),
      })
    );
    const { supplier } = await supRes.json();

    // Switch session to STAFF -> must receive 403 across all sensitive supply/cost APIs
    setSessionForUser(staff);

    const checks = await Promise.all([
      rawMaterialsGet(new NextRequest("http://localhost/api/raw-materials")),
      rawMaterialsPost(
        new Request("http://localhost/api/raw-materials", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: "X", name: "Y" }),
        })
      ),
      rawMaterialDetailGet(
        new NextRequest(`http://localhost/api/raw-materials/${material._id}`),
        { params: Promise.resolve({ id: material._id }) }
      ),
      rawMaterialPatch(
        new NextRequest(`http://localhost/api/raw-materials/${material._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Hacked" }),
        }),
        { params: Promise.resolve({ id: material._id }) }
      ),
      rawMaterialAdjustPost(
        new NextRequest(
          `http://localhost/api/raw-materials/${material._id}/adjust`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              adjustmentType: "ADJUSTMENT_IN",
              quantity: 5,
              notes: "Attempt",
            }),
          }
        ),
        { params: Promise.resolve({ id: material._id }) }
      ),
      purchasesGet(new NextRequest("http://localhost/api/raw-purchases")),
      purchasesPost(
        new Request("http://localhost/api/raw-purchases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ),
      purchaseDetailGet(
        new NextRequest(`http://localhost/api/raw-purchases/${fakeId}`),
        { params: Promise.resolve({ id: fakeId }) }
      ),
      suppliersGet(new NextRequest("http://localhost/api/suppliers")),
      suppliersPost(
        new Request("http://localhost/api/suppliers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "X", partyType: "FABRIC_SUPPLIER" }),
        })
      ),
      supplierDetailGet(
        new NextRequest(`http://localhost/api/suppliers/${supplier._id}`),
        { params: Promise.resolve({ id: supplier._id }) }
      ),
      supplierPatch(
        new NextRequest(`http://localhost/api/suppliers/${supplier._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ city: "Pune" }),
        }),
        { params: Promise.resolve({ id: supplier._id }) }
      ),
      supplierPaymentsGet(
        new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`),
        { params: Promise.resolve({ id: supplier._id }) }
      ),
      supplierPaymentsPost(
        new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentDate: "2026-11-12",
            amount: 100,
            paymentMode: "CASH",
          }),
        }),
        { params: Promise.resolve({ id: supplier._id }) }
      ),
    ]);

    for (const res of checks) {
      expect(res.status).toBe(403);
    }

    // ACCOUNTANT can view raw materials & record purchases/payments, but cannot mutate material catalog
    setSessionForUser(accountant);
    const acctViewMat = await rawMaterialsGet(
      new NextRequest("http://localhost/api/raw-materials")
    );
    expect(acctViewMat.status).toBe(200);

    const acctCreateMat = await rawMaterialsPost(
      new Request("http://localhost/api/raw-materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "FAB-ACCT", name: "Test" }),
      })
    );
    expect(acctCreateMat.status).toBe(403);

    const acctPayRes = await supplierPaymentsPost(
      new NextRequest(`http://localhost/api/suppliers/${supplier._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: "2026-11-12",
          amount: 500,
          paymentMode: "CASH",
          notes: "Advance payment by accountant",
        }),
      }),
      { params: Promise.resolve({ id: supplier._id }) }
    );
    expect(acctPayRes.status).toBe(201);
  });
});
