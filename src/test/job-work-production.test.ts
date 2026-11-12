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
import { RawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { Supplier } from "@/models/Supplier";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { ProductionReceipt } from "@/models/ProductionReceipt";
import { calculateProductionBatchCostPaise } from "@/lib/domain/product-pricing";
import {
  GET as jobWorkGet,
  POST as jobWorkPost,
} from "@/app/api/job-work/route";
import {
  GET as jobWorkDetailGet,
  PATCH as jobWorkPatch,
} from "@/app/api/job-work/[id]/route";
import { POST as jobWorkDispatchPost } from "@/app/api/job-work/[id]/dispatch/route";
import { POST as jobWorkReceiptPost } from "@/app/api/job-work/[id]/receipts/route";
import { GET as productionReceiptsGet } from "@/app/api/production-receipts/route";
import { GET as jobWorkReportGet } from "@/app/api/job-work/report/route";
import { POST as supplierPaymentsPost } from "@/app/api/suppliers/[id]/payments/route";
import { GET as rawMaterialDetailGet } from "@/app/api/raw-materials/[id]/route";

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

async function seedTestContext() {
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
      username: `jw_admin_${suffix}`,
      name: "Admin User",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `jw_staff_${suffix}`,
      name: "Billing Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `jw_acct_${suffix}`,
      name: "Accounts Lead",
      passwordHash: acctHash,
      role: "ACCOUNTANT",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);

  const style = await ProductStyle.create({
    styleCode: `LN${suffix.slice(-4).toUpperCase()}`,
    name: "Pure Linen Classic",
    category: "Casual",
    fabricType: "Linen",
    status: "ACTIVE",
  });

  const [varM, varL] = await Promise.all([
    ProductVariant.create({
      productStyleId: style._id,
      color: "Sky Blue",
      size: "M",
      sku: `${style.styleCode}-SKY-M`,
      wholesaleRatePaise: 49000, // ₹490
      mrpPaise: 69900,
      costPricePaise: 20000, // ₹200 existing avg cost
      currentStock: 10,
      defectiveStock: 0,
      minStockLevel: 5,
      isActive: true,
    }),
    ProductVariant.create({
      productStyleId: style._id,
      color: "Sky Blue",
      size: "L",
      sku: `${style.styleCode}-SKY-L`,
      wholesaleRatePaise: 51000,
      mrpPaise: 72900,
      costPricePaise: 0,
      currentStock: 0,
      defectiveStock: 0,
      minStockLevel: 5,
      isActive: true,
    }),
  ]);

  const fabric = await RawMaterial.create({
    code: `FAB-${suffix.slice(-4).toUpperCase()}`,
    name: "Belgian Linen 60 Lea",
    materialType: "FABRIC",
    fabricType: "Linen",
    color: "Sky Blue",
    unit: "METER",
    currentStock: 200,
    reorderLevel: 30,
    avgCostPerUnitPaise: 20000, // ₹200/m
    lastPurchaseRatePaise: 20000,
    isActive: true,
  });

  await StockMovement.create({
    itemType: "RAW_MATERIAL",
    stockBucket: "SELLABLE",
    rawMaterialId: fabric._id,
    skuLabel: fabric.code,
    movementType: "OPENING_STOCK",
    quantityDelta: 200,
    balanceAfter: 200,
    unit: "METER",
    unitCostPaise: 20000,
    totalValuePaise: 4000000,
    referenceType: "OPENING_BALANCE",
    referenceId: fabric._id,
    referenceNumber: fabric.code,
    notes: "Opening linen roll",
    createdBy: admin._id,
    createdByName: admin.name,
  });

  const worker = await Supplier.create({
    name: `Om Sai Garments ${suffix.slice(-4)}`,
    partyType: "JOB_WORKER",
    contactPerson: "Suresh Karigar",
    phone: "9820012345",
    city: "Bhiwandi",
    defaultStitchingRatePaise: 6500, // ₹65/shirt
    openingBalancePaise: 0,
    outstandingPayablePaise: 0,
    isActive: true,
  });

  return { admin, staff, accountant, style, varM, varL, fabric, worker };
}

describe("Milestone 6 — Job Work & Production Management", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("calculates proportional partial & closing batch production costs accurately", () => {
    const partial = calculateProductionBatchCostPaise({
      items: [
        { productVariantId: "v1", size: "M", acceptedQty: 25, rejectedQty: 0 },
        { productVariantId: "v2", size: "L", acceptedQty: 25, rejectedQty: 2 },
      ],
      unallocatedFabricPoolPaise: 1000000, // ₹10,000 for 100 shirts
      unallocatedAccessoriesPoolPaise: 100000, // ₹1,000 for 100 shirts
      remainingPlannedPieces: 100,
      isClosingBatch: false,
      receiptAccessoriesCostPaise: 0,
      stitchingCostPaise: 325000, // 50 * ₹65 = ₹3,250
      packagingCostPaise: 25000, // ₹250
      transportCostPaise: 50000, // ₹500
      otherFinishingCostPaise: 0,
      allocationMethod: "EQUAL_PER_GOOD_SHIRT",
    });

    // 50 good out of 100 planned -> 50% of ₹10,000 fabric = ₹5,000 & 50% of ₹1,000 acc = ₹500
    expect(partial.fabricConsumedCostPaise).toBe(500000);
    expect(partial.totalAccessoriesCostPaise).toBe(50000);
    // Total = ₹5,000 + ₹500 + ₹3,250 + ₹250 + ₹500 = ₹9,500 across 50 good shirts => ₹190/shirt
    expect(partial.totalBatchCostPaise).toBe(950000);
    expect(partial.allocatedCostPerGoodShirtPaise).toBe(19000);

    // Closing batch with 45 good + 3 defective absorbs remaining ₹5,000 fabric + ₹500 accessories
    const closing = calculateProductionBatchCostPaise({
      items: [
        { productVariantId: "v1", size: "M", acceptedQty: 25, rejectedQty: 1 },
        { productVariantId: "v2", size: "L", acceptedQty: 20, rejectedQty: 2 },
      ],
      unallocatedFabricPoolPaise: 500000,
      unallocatedAccessoriesPoolPaise: 50000,
      remainingPlannedPieces: 48,
      isClosingBatch: true,
      stitchingCostPaise: 292500, // ₹2,925
      packagingCostPaise: 0,
      transportCostPaise: 0,
      otherFinishingCostPaise: 0,
      allocationMethod: "EQUAL_PER_GOOD_SHIRT",
    });

    expect(closing.fabricConsumedCostPaise).toBe(500000);
    expect(closing.totalBatchCostPaise).toBe(842500);
    expect(closing.allocatedCostPerGoodShirtPaise).toBe(Math.round(842500 / 45));

    // Size-weighted hook distributes heavier cost to larger sizes
    const weighted = calculateProductionBatchCostPaise({
      items: [
        {
          productVariantId: "v1",
          size: "M",
          acceptedQty: 10,
          rejectedQty: 0,
          weightFactor: 0.9,
        },
        {
          productVariantId: "v2",
          size: "XXL",
          acceptedQty: 10,
          rejectedQty: 0,
          weightFactor: 1.1,
        },
      ],
      unallocatedFabricPoolPaise: 200000,
      unallocatedAccessoriesPoolPaise: 0,
      remainingPlannedPieces: 20,
      isClosingBatch: true,
      stitchingCostPaise: 100000,
      allocationMethod: "SIZE_WEIGHTED",
    });
    expect(weighted.lines[1].unitCostPaise).toBeGreaterThan(
      weighted.lines[0].unitCostPaise
    );
  });

  it("supports Draft creation, draft edits, atomic Dispatch, Challan cancel returning material, and blocks over-stock dispatch", async () => {
    const ctx = await seedTestContext();
    setSessionForUser(ctx.admin);

    // 1. Create Draft -> raw material stock stays 200 m
    const draftRes = await jobWorkPost(
      new Request("http://localhost/api/job-work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobWorkerId: ctx.worker._id.toString(),
          productStyleId: ctx.style._id.toString(),
          primaryColor: "Sky Blue",
          orderDate: "2026-11-10",
          expectedReturnDate: "2026-11-20",
          status: "DRAFT",
          rawMaterialsIssued: [
            { rawMaterialId: ctx.fabric._id.toString(), quantityIssued: 70 },
          ],
          targetVariants: [
            { productVariantId: ctx.varM._id.toString(), plannedQty: 20 },
            { productVariantId: ctx.varL._id.toString(), plannedQty: 20 },
          ],
          agreedStitchingRatePerPiece: 65,
          accessoriesSummary: "240 Mother-of-pearl buttons",
          accessoriesCost: 400,
          instructions: "French placket, double stitched collar",
        }),
      })
    );
    expect(draftRes.status).toBe(201);
    const draftData = await draftRes.json();
    expect(draftData.order.status).toBe("DRAFT");
    expect(draftData.order.totalPlannedPieces).toBe(40);

    let fabricDoc = await RawMaterial.findById(ctx.fabric._id).lean();
    expect(fabricDoc?.currentStock).toBe(200);

    // 2. Edit Draft quantities
    const editRes = await jobWorkPatch(
      new NextRequest(`http://localhost/api/job-work/${draftData.order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVariants: [
            { productVariantId: ctx.varM._id.toString(), plannedQty: 30 },
            { productVariantId: ctx.varL._id.toString(), plannedQty: 20 },
          ],
          rawMaterialsIssued: [
            { rawMaterialId: ctx.fabric._id.toString(), quantityIssued: 85 },
          ],
        }),
      }),
      { params: Promise.resolve({ id: draftData.order._id }) }
    );
    expect(editRes.status).toBe(200);
    const edited = await editRes.json();
    expect(edited.order.totalPlannedPieces).toBe(50);

    // 3. Dispatch fails cleanly when requesting more than 200 m
    const overDispatchRes = await jobWorkDispatchPost(
      new NextRequest(
        `http://localhost/api/job-work/${draftData.order._id}/dispatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawMaterialsIssued: [
              { rawMaterialId: ctx.fabric._id.toString(), quantityIssued: 250 },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ id: draftData.order._id }) }
    );
    expect(overDispatchRes.status).toBe(400);

    // 4. Valid Dispatch deducts 85 m atomically -> 115 m remaining
    const dispRes = await jobWorkDispatchPost(
      new NextRequest(
        `http://localhost/api/job-work/${draftData.order._id}/dispatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dispatchDate: "2026-11-11",
          }),
        }
      ),
      { params: Promise.resolve({ id: draftData.order._id }) }
    );
    expect(dispRes.status).toBe(200);
    const dispatched = await dispRes.json();
    expect(dispatched.order.status).toBe("ISSUED");

    fabricDoc = await RawMaterial.findById(ctx.fabric._id).lean();
    expect(fabricDoc?.currentStock).toBe(115);

    // 5. Cancel dispatched order (before any receipt) returns all 85 m back -> 200 m!
    const cancelRes = await jobWorkPatch(
      new NextRequest(`http://localhost/api/job-work/${draftData.order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CANCELLED",
          reason: "Test reversal",
        }),
      }),
      { params: Promise.resolve({ id: draftData.order._id }) }
    );
    expect(cancelRes.status).toBe(200);
    const cancelled = await cancelRes.json();
    expect(cancelled.order.status).toBe("CANCELLED");

    fabricDoc = await RawMaterial.findById(ctx.fabric._id).lean();
    expect(fabricDoc?.currentStock).toBe(200);
  });

  it("handles multiple partial Production Receipts, isolates defective stock, returns unused fabric, posts ledger & payments, and compiles Job Work Report", async () => {
    const ctx = await seedTestContext();
    setSessionForUser(ctx.admin);

    // Create and dispatch 50 shirts (M:25, L:25) using 85 m @ ₹200/m = ₹17,000 fabric + ₹500 batch accessories
    const createRes = await jobWorkPost(
      new Request("http://localhost/api/job-work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobWorkerId: ctx.worker._id.toString(),
          productStyleId: ctx.style._id.toString(),
          primaryColor: "Sky Blue",
          orderDate: "2026-11-10",
          status: "ISSUED",
          rawMaterialsIssued: [
            { rawMaterialId: ctx.fabric._id.toString(), quantityIssued: 85 },
          ],
          targetVariants: [
            { productVariantId: ctx.varM._id.toString(), plannedQty: 25 },
            { productVariantId: ctx.varL._id.toString(), plannedQty: 25 },
          ],
          agreedStitchingRatePerPiece: 65,
          accessoriesCost: 500,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { order } = await createRes.json();

    // Move to IN_PROGRESS
    const progRes = await jobWorkPatch(
      new NextRequest(`http://localhost/api/job-work/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      }),
      { params: Promise.resolve({ id: order._id }) }
    );
    expect(progRes.status).toBe(200);
    expect((await progRes.json()).order.status).toBe("IN_PROGRESS");

    // Partial Receipt #1: M: 15 good + 0 def, L: 10 good + 2 def, stitching ₹1,625, packaging ₹150, transport ₹100
    const rec1Res = await jobWorkReceiptPost(
      new NextRequest(`http://localhost/api/job-work/${order._id}/receipts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptDate: "2026-11-12",
          items: [
            {
              productVariantId: ctx.varM._id.toString(),
              acceptedQty: 15,
              rejectedQty: 0,
            },
            {
              productVariantId: ctx.varL._id.toString(),
              acceptedQty: 10,
              rejectedQty: 2,
            },
          ],
          stitchingCharges: 1625, // 25 * ₹65
          packagingCost: 150,
          transportCost: 100,
          markCompleted: false,
          paidAmount: 625,
          paymentMode: "UPI",
          paymentReferenceNo: "UPI-101",
        }),
      }),
      { params: Promise.resolve({ id: order._id }) }
    );
    expect(rec1Res.status).toBe(201);
    const rec1Data = await rec1Res.json();
    expect(rec1Data.order.status).toBe("PARTIAL_RECEIVED");
    expect(rec1Data.receipt.balancePayablePaise).toBe(100000); // ₹1,625 - ₹625 = ₹1,000

    // Verify Var L sellable is +10 ONLY (never +2 defective), defectiveStock is +2!
    const varLAft1 = await ProductVariant.findById(ctx.varL._id).lean();
    expect(varLAft1?.currentStock).toBe(10);
    expect(varLAft1?.defectiveStock).toBe(2);

    // Cancellation MUST now fail since receipt exists
    const badCancelRes = await jobWorkPatch(
      new NextRequest(`http://localhost/api/job-work/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      }),
      { params: Promise.resolve({ id: order._id }) }
    );
    expect(badCancelRes.status).toBe(400);

    // Partial Receipt #2 (Closing batch): M: 10 good + 0 def, L: 11 good + 2 def, unused fabric returned = 5 m, wastage = 1.5 m
    const rec2Res = await jobWorkReceiptPost(
      new NextRequest(`http://localhost/api/job-work/${order._id}/receipts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptDate: "2026-11-15",
          items: [
            {
              productVariantId: ctx.varM._id.toString(),
              acceptedQty: 10,
              rejectedQty: 0,
            },
            {
              productVariantId: ctx.varL._id.toString(),
              acceptedQty: 11,
              rejectedQty: 2,
            },
          ],
          stitchingCharges: 1365, // 21 * ₹65
          wastageQuantity: 1.5,
          wastageNotes: "Cutting end bits",
          unusedMaterialsReturned: [
            { rawMaterialId: ctx.fabric._id.toString(), quantityReturned: 5 },
          ],
          markCompleted: true,
          paidAmount: 0,
          paymentMode: "CREDIT",
        }),
      }),
      { params: Promise.resolve({ id: order._id }) }
    );
    expect(rec2Res.status).toBe(201);
    const rec2Data = await rec2Res.json();
    expect(rec2Data.order.status).toBe("COMPLETED");
    expect(rec2Data.order.totalReceivedPieces).toBe(46); // 25 + 21 good
    expect(rec2Data.order.totalRejectedPieces).toBe(4); // 2 + 2 defective

    // Check RawMaterial stock & ledger math reconciliation:
    // 200 opening - 85 issued + 5 returned = 120 m!
    const matDetRes = await rawMaterialDetailGet(
      new NextRequest(`http://localhost/api/raw-materials/${ctx.fabric._id}`),
      { params: Promise.resolve({ id: ctx.fabric._id.toString() }) }
    );
    expect(matDetRes.status).toBe(200);
    const matDet = await matDetRes.json();
    expect(matDet.material.currentStock).toBe(120);
    expect(matDet.material.totalIssuedQty).toBe(80); // 85 issued - 5 returned = 80 net issued!
    expect(matDet.material.openingStockQty).toBe(200);

    // Check Variant M & L final sellable vs defective
    const [finalM, finalL] = await Promise.all([
      ProductVariant.findById(ctx.varM._id).lean(),
      ProductVariant.findById(ctx.varL._id).lean(),
    ]);
    // M had 10 opening @ ₹200 + 15 + 10 received => 35 sellable pcs, weighted cost updated > 20000
    expect(finalM?.currentStock).toBe(35);
    expect(finalM?.defectiveStock).toBe(0);
    expect(finalM?.costPricePaise).toBeGreaterThan(20000);
    // L had 0 opening => 21 sellable pcs, 4 defective pcs
    expect(finalL?.currentStock).toBe(21);
    expect(finalL?.defectiveStock).toBe(4);

    // Verify Job Worker Ledger & settle remaining stitching payable via SupplierPayment productionAllocations
    // Total stitching billed = 1625 + 1365 = ₹2,990; Paid immediately = ₹625 -> Due = ₹2,365
    let workerDoc = await Supplier.findById(ctx.worker._id).lean();
    expect(workerDoc?.totalBilledPaise).toBe(299000);
    expect(workerDoc?.totalPaidPaise).toBe(62500);
    expect(workerDoc?.outstandingPayablePaise).toBe(236500);

    const settleRes = await supplierPaymentsPost(
      new NextRequest(`http://localhost/api/suppliers/${ctx.worker._id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: "2026-11-16",
          amount: 2365,
          paymentMode: "BANK_TRANSFER",
          referenceNo: "NEFT-889",
          notes: "Full stitching settlement",
          productionAllocations: [
            { productionReceiptId: rec1Data.receipt._id, amount: 1000 },
            { productionReceiptId: rec2Data.receipt._id, amount: 1365 },
          ],
        }),
      }),
      { params: Promise.resolve({ id: ctx.worker._id.toString() }) }
    );
    expect(settleRes.status).toBe(201);

    workerDoc = await Supplier.findById(ctx.worker._id).lean();
    expect(workerDoc?.outstandingPayablePaise).toBe(0);

    const [r1After, r2After, ledgerEntries] = await Promise.all([
      ProductionReceipt.findById(rec1Data.receipt._id).lean(),
      ProductionReceipt.findById(rec2Data.receipt._id).lean(),
      SupplierLedgerEntry.find({ supplierId: ctx.worker._id }).lean(),
    ]);
    expect(r1After?.balancePayablePaise).toBe(0);
    expect(r2After?.balancePayablePaise).toBe(0);
    expect(
      ledgerEntries.some((e) => e.entryType === "JOB_WORK_CHARGE")
    ).toBe(true);

    // Verify Job Work Report endpoint
    const repRes = await jobWorkReportGet(
      new NextRequest("http://localhost/api/job-work/report")
    );
    expect(repRes.status).toBe(200);
    const { report } = await repRes.json();
    expect(report.totalOrders).toBe(1);
    expect(report.completedOrders).toBe(1);
    expect(report.pendingOrders).toBe(0);
    expect(report.totalFabricIssuedQty).toBe(85);
    expect(report.totalUnusedFabricReturnedQty).toBe(5);
    expect(report.netFabricConsumedQty).toBe(80);
    expect(report.totalShirtsProduced).toBe(46);
    expect(report.defectiveQuantity).toBe(4);
    expect(report.jobWorkerPayablePaise).toBe(0);
    // Total prod cost = net fabric (80*₹200 = ₹16,000) + acc ₹500 + stitch ₹2,990 + pack/trans ₹250 = ₹19,740
    expect(report.productionCostPaise).toBe(1974000);
  });

  it("enforces strict RBAC for STAFF and ACCOUNTANT across job work endpoints", async () => {
    const ctx = await seedTestContext();
    setSessionForUser(ctx.admin);

    const createdRes = await jobWorkPost(
      new Request("http://localhost/api/job-work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobWorkerId: ctx.worker._id.toString(),
          productStyleId: ctx.style._id.toString(),
          primaryColor: "Sky Blue",
          orderDate: "2026-11-10",
          status: "DRAFT",
          rawMaterialsIssued: [
            { rawMaterialId: ctx.fabric._id.toString(), quantityIssued: 40 },
          ],
          targetVariants: [
            { productVariantId: ctx.varM._id.toString(), plannedQty: 20 },
          ],
          agreedStitchingRatePerPiece: 65,
        }),
      })
    );
    const { order } = await createdRes.json();

    // STAFF must get 403 on every job work route
    setSessionForUser(ctx.staff);
    expect(
      (await jobWorkGet(new NextRequest("http://localhost/api/job-work"))).status
    ).toBe(403);
    expect(
      (
        await jobWorkDetailGet(
          new NextRequest(`http://localhost/api/job-work/${order._id}`),
          { params: Promise.resolve({ id: order._id }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await jobWorkPost(
          new Request("http://localhost/api/job-work", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await productionReceiptsGet(
          new NextRequest("http://localhost/api/production-receipts")
        )
      ).status
    ).toBe(403);
    expect(
      (
        await jobWorkReportGet(
          new NextRequest("http://localhost/api/job-work/report")
        )
      ).status
    ).toBe(403);

    // ACCOUNTANT has jobWork:view (200) but NOT jobWork:manage (403)
    setSessionForUser(ctx.accountant);
    expect(
      (await jobWorkGet(new NextRequest("http://localhost/api/job-work"))).status
    ).toBe(200);
    expect(
      (
        await jobWorkReportGet(
          new NextRequest("http://localhost/api/job-work/report")
        )
      ).status
    ).toBe(200);
    expect(
      (
        await jobWorkDispatchPost(
          new NextRequest(`http://localhost/api/job-work/${order._id}/dispatch`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: order._id }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await jobWorkReceiptPost(
          new NextRequest(`http://localhost/api/job-work/${order._id}/receipts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: order._id }) }
        )
      ).status
    ).toBe(403);
  });
});
