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
import { StockMovement } from "@/models/StockMovement";
import { AuditLog } from "@/models/AuditLog";
import { validateStockAdjustmentInput } from "@/lib/validation/phase2";
import { calculateColourSetInventoryBreakdown } from "@/lib/domain/product-pricing";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { GET as inventoryProductGet } from "@/app/api/inventory/[id]/route";
import { POST as inventoryAdjustPost } from "@/app/api/inventory/adjust/route";
import { GET as inventoryMovementsGet } from "@/app/api/inventory/movements/route";
import { PATCH as minStockPatch } from "@/app/api/inventory/variants/[id]/min-stock/route";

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

async function seedInventoryTestContext() {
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
      username: `inv_admin_${suffix}`,
      name: "Inventory Admin",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `inv_staff_${suffix}`,
      name: "Counter Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `inv_acct_${suffix}`,
      name: "Chief Accountant",
      passwordHash: acctHash,
      role: "ACCOUNTANT",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);

  const style = await ProductStyle.create({
    styleCode: `LIN-${suffix.toUpperCase()}`,
    name: "Pure Linen Mandarin Shirt",
    category: "Casual",
    fabricType: "Linen",
    status: "ACTIVE",
    createdBy: admin._id,
  });

  // Black: S=10, M=12, L=8, XL=15, XXL=6 -> 51 sellable pcs, 6 complete sets (limiting XXL=6), 21 loose
  const blackSpecs = [
    { size: "S", stock: 10, defective: 0, min: 10, cost: 25000, rate: 38000 },
    { size: "M", stock: 12, defective: 2, min: 10, cost: 26000, rate: 39000 },
    { size: "L", stock: 8, defective: 0, min: 10, cost: 27000, rate: 40000 },
    { size: "XL", stock: 15, defective: 1, min: 10, cost: 28000, rate: 42000 },
    { size: "XXL", stock: 6, defective: 0, min: 8, cost: 29000, rate: 44000 },
  ];

  const blackVariants = [];
  for (const sp of blackSpecs) {
    const v = await ProductVariant.create({
      productStyleId: style._id,
      color: "Black",
      size: sp.size,
      sku: `${style.styleCode}-BLK-${sp.size}`,
      costPricePaise: sp.cost,
      wholesaleRatePaise: sp.rate,
      mrpPaise: sp.rate * 2,
      currentStock: sp.stock,
      defectiveStock: sp.defective,
      minStockLevel: sp.min,
      isActive: true,
      createdBy: admin._id,
    });
    blackVariants.push(v);

    await StockMovement.create({
      itemType: "FINISHED_GOOD",
      stockBucket: "SELLABLE",
      productStyleId: style._id,
      productVariantId: v._id,
      color: "Black",
      size: sp.size,
      skuLabel: v.sku,
      movementType: "OPENING_STOCK",
      quantityDelta: sp.stock,
      balanceAfter: sp.stock,
      unit: "PIECE",
      unitCostPaise: sp.cost,
      totalValuePaise: sp.stock * sp.cost,
      referenceType: "OPENING_BALANCE",
      referenceNumber: "OPENING",
      notes: "Initial finished goods stock",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    if (sp.defective > 0) {
      await StockMovement.create({
        itemType: "FINISHED_GOOD",
        stockBucket: "DEFECTIVE",
        productStyleId: style._id,
        productVariantId: v._id,
        color: "Black",
        size: sp.size,
        skuLabel: v.sku,
        movementType: "JOB_DEFECTIVE",
        quantityDelta: sp.defective,
        balanceAfter: sp.defective,
        unit: "PIECE",
        unitCostPaise: 0,
        totalValuePaise: 0,
        referenceType: "PRODUCTION_RECEIPT",
        referenceNumber: "PRD-SEED-01",
        notes: "Stitching defect logged",
        createdBy: admin._id,
        createdByName: admin.name,
      });
    }
  }

  await SizeSet.create({
    setName: "Classic 5-Size Set",
    setCode: `${style.styleCode}-BLK-SET`,
    productStyleId: style._id,
    color: "Black",
    items: blackVariants.map((v) => ({
      productVariantId: v._id,
      size: v.size,
      qty: 1,
    })),
    totalShirtsPerSet: 5,
    isDefault: true,
    isActive: true,
    createdBy: admin._id,
  });

  // White: M=20 (min 5), L=0 (out of stock, min 10)
  const whiteM = await ProductVariant.create({
    productStyleId: style._id,
    color: "White",
    size: "M",
    sku: `${style.styleCode}-WHT-M`,
    costPricePaise: 24000,
    wholesaleRatePaise: 36000,
    mrpPaise: 70000,
    currentStock: 20,
    defectiveStock: 0,
    minStockLevel: 5,
    isActive: true,
    createdBy: admin._id,
  });

  const whiteL = await ProductVariant.create({
    productStyleId: style._id,
    color: "White",
    size: "L",
    sku: `${style.styleCode}-WHT-L`,
    costPricePaise: 25000,
    wholesaleRatePaise: 38000,
    mrpPaise: 74000,
    currentStock: 0,
    defectiveStock: 0,
    minStockLevel: 10,
    isActive: true,
    createdBy: admin._id,
  });

  return {
    admin,
    staff,
    accountant,
    style,
    blackVariants,
    whiteM,
    whiteL,
  };
}

describe("Milestone 7 — Finished Goods Inventory Management", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("computes exact complete-set availability (FLOOR across sizes), leftover loose pieces, and valuations", () => {
    const breakdown = calculateColourSetInventoryBreakdown({
      variants: [
        { productVariantId: "vS", size: "S", currentStock: 10 },
        { productVariantId: "vM", size: "M", currentStock: 12 },
        { productVariantId: "vL", size: "L", currentStock: 8 },
        { productVariantId: "vXL", size: "XL", currentStock: 15 },
        { productVariantId: "vXXL", size: "XXL", currentStock: 6 },
      ],
      sizeSets: [
        {
          _id: "ss1",
          setName: "Standard 5-Pc Set",
          setCode: "STD5",
          isDefault: true,
          items: [
            { productVariantId: "vS", size: "S", qty: 1 },
            { productVariantId: "vM", size: "M", qty: 1 },
            { productVariantId: "vL", size: "L", qty: 1 },
            { productVariantId: "vXL", size: "XL", qty: 1 },
            { productVariantId: "vXXL", size: "XXL", qty: 1 },
          ],
        },
        {
          _id: "ss2",
          setName: "Double-M Ratio Set (6-Pc)",
          setCode: "DBL6",
          isDefault: false,
          items: [
            { productVariantId: "vS", size: "S", qty: 1 },
            { productVariantId: "vM", size: "M", qty: 2 },
            { productVariantId: "vL", size: "L", qty: 1 },
            { productVariantId: "vXL", size: "XL", qty: 1 },
            { productVariantId: "vXXL", size: "XXL", qty: 1 },
          ],
        },
      ],
    });

    expect(breakdown.totalSellablePieces).toBe(51);
    expect(breakdown.completeSetsAvailable).toBe(6);
    expect(breakdown.limitingSize).toBe("XXL");
    expect(breakdown.loosePieces).toBe(21); // 51 - (6 * 5) = 21
    expect(breakdown.looseByVariantId).toEqual({
      vS: 4,
      vM: 6,
      vL: 2,
      vXL: 9,
      vXXL: 0,
    });

    // Secondary ratio set: M has 12 / 2 = 6 sets, XXL has 6 / 1 = 6 sets -> 6 sets, 15 loose (51 - 36)
    const ratioSet = breakdown.setBreakdowns[1];
    expect(ratioSet.availableCompleteSets).toBe(6);
    expect(ratioSet.loosePieces).toBe(15);
  });

  it("returns full overview, product colour/size breakdown, defective isolation, and movement summary via API", async () => {
    const ctx = await seedInventoryTestContext();
    setSessionForUser(ctx.admin);

    const overviewRes = await inventoryGet(
      new NextRequest("http://localhost/api/inventory")
    );
    expect(overviewRes.status).toBe(200);
    const overview = await overviewRes.json();

    // Black (51) + White (20) = 71 sellable pieces; defective 3 (M=2, XL=1) strictly separated
    expect(overview.summary.totalShirtPieces).toBe(71);
    expect(overview.summary.totalDefectivePieces).toBe(3);
    expect(overview.summary.totalCompleteSets).toBe(6);
    expect(overview.summary.totalLoosePieces).toBe(41); // Black loose 21 + White loose 20 (no set)
    expect(overview.summary.totalStyles).toBe(1);
    expect(overview.summary.totalStyleColors).toBe(2);

    // Expected Cost Valuation = 10*25000 + 12*26000 + 8*27000 + 15*28000 + 6*29000 + 20*24000
    // = 250000 + 312000 + 216000 + 420000 + 174000 + 480000 = 1,852,000 paise (₹18,520)
    expect(overview.summary.totalCostValuationPaise).toBe(1852000);
    // Low/Out variants: S(10<=10), L(8<=10), XXL(6<=8), White-L(0<=10) -> 4 variants (1 out of stock)
    expect(overview.summary.lowOrOutVariantsCount).toBe(4);
    expect(overview.summary.outOfStockVariantsCount).toBe(1);
    expect(overview.defectiveVariants.length).toBe(2);

    // Product detail endpoint
    const detailRes = await inventoryProductGet(
      new NextRequest(`http://localhost/api/inventory/${ctx.style._id}`),
      { params: Promise.resolve({ id: ctx.style._id.toString() }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.product.colorGroups).toHaveLength(2);
    const blackGroup = detail.product.colorGroups.find(
      (g: { color: string }) => g.color === "Black"
    );
    expect(blackGroup.completeSetsAvailable).toBe(6);
    expect(blackGroup.loosePieces).toBe(21);
    expect(blackGroup.totalDefectivePieces).toBe(3);
    expect(detail.movementSummary.openingStockQty).toBe(51);
    expect(detail.movementSummary.damagedDefectiveQty).toBe(3);
  });

  it("executes atomic stock adjustments, blocks negative stock, logs AuditLog & StockMovement, and updates min levels", async () => {
    const ctx = await seedInventoryTestContext();
    setSessionForUser(ctx.admin);

    const blackL = ctx.blackVariants[2]; // 8 sellable, 0 defective

    // 1. Reject missing confirmation checkbox
    const unconfirmedRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "INCREASE_SELLABLE",
          quantity: 5,
          reason: "Cycle count recount",
          confirmAdjustment: false,
        }),
      })
    );
    expect(unconfirmedRes.status).toBe(400);

    // 2. Reject negative stock (reducing 9 from 8 available)
    const negRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "DECREASE_SELLABLE",
          quantity: 9,
          reason: "Attempt negative stock",
          confirmAdjustment: true,
        }),
      })
    );
    expect(negRes.status).toBe(400);
    const negErr = await negRes.json();
    expect(negErr.error).toContain("negative stock is not permitted");

    // 3. Increase sellable (+4 -> 12 pcs)
    const incRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "INCREASE_SELLABLE",
          quantity: 4,
          reason: "Found 4 extra shirts in rack B2",
          confirmAdjustment: true,
        }),
      })
    );
    expect(incRes.status).toBe(200);
    expect((await incRes.json()).variant.currentStock).toBe(12);

    // 4. Mark 2 pcs damaged (sellable 12 -> 10, defective 0 -> 2)
    const dmgRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "MARK_DAMAGED",
          quantity: 2,
          reason: "Button tear during steaming",
          confirmAdjustment: true,
        }),
      })
    );
    expect(dmgRes.status).toBe(200);
    const dmgBody = await dmgRes.json();
    expect(dmgBody.variant.currentStock).toBe(10);
    expect(dmgBody.variant.defectiveStock).toBe(2);

    // 5. Restore 1 defective to sellable (sellable 10 -> 11, defective 2 -> 1)
    const restRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "RESTORE_DEFECTIVE",
          quantity: 1,
          reason: "Button re-stitched cleanly",
          confirmAdjustment: true,
        }),
      })
    );
    expect(restRes.status).toBe(200);
    const restBody = await restRes.json();
    expect(restBody.variant.currentStock).toBe(11);
    expect(restBody.variant.defectiveStock).toBe(1);

    // 6. Write off 1 defective (defective 1 -> 0), then block writing off again
    const woffRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "WRITE_OFF_DEFECTIVE",
          quantity: 1,
          reason: "Permanent ink spot scrap",
          confirmAdjustment: true,
        }),
      })
    );
    expect(woffRes.status).toBe(200);
    expect((await woffRes.json()).variant.defectiveStock).toBe(0);

    const woffFail = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: blackL._id.toString(),
          adjustmentAction: "WRITE_OFF_DEFECTIVE",
          quantity: 1,
          reason: "Exceed defective stock",
          confirmAdjustment: true,
        }),
      })
    );
    expect(woffFail.status).toBe(400);

    // 7. Update minStockLevel from 10 -> 15 (blackL at 11 becomes LOW_STOCK)
    const minRes = await minStockPatch(
      new NextRequest(
        `http://localhost/api/inventory/variants/${blackL._id}/min-stock`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minStockLevel: 15 }),
        }
      ),
      { params: Promise.resolve({ id: blackL._id.toString() }) }
    );
    expect(minRes.status).toBe(200);
    const minBody = await minRes.json();
    expect(minBody.variant.minStockLevel).toBe(15);
    expect(minBody.variant.stockStatus).toBe("LOW_STOCK");

    // 8. Verify immutable AuditLogs and StockMovements created
    const auditLogs = await AuditLog.find({
      entityId: blackL._id.toString(),
    }).lean();
    expect(
      auditLogs.filter((l) => l.action === "FINISHED_GOOD_STOCK_ADJUSTED").length
    ).toBe(4);
    expect(
      auditLogs.filter((l) => l.action === "VARIANT_MIN_STOCK_UPDATED").length
    ).toBe(1);

    const mvRes = await inventoryMovementsGet(
      new NextRequest(
        `http://localhost/api/inventory/movements?productVariantId=${blackL._id}&movementType=DAMAGED`
      )
    );
    expect(mvRes.status).toBe(200);
    const mvData = await mvRes.json();
    expect(mvData.movements.length).toBeGreaterThanOrEqual(3); // +2 dmg, -1 restore, -1 writeoff
  });

  it("enforces strict RBAC for STAFF and ACCOUNTANT and redacts all cost valuations for STAFF", async () => {
    const ctx = await seedInventoryTestContext();
    const targetVariantId = ctx.blackVariants[0]._id.toString();

    // Unauthenticated
    mockSessionHolder.value = null;
    expect(
      (await inventoryGet(new NextRequest("http://localhost/api/inventory")))
        .status
    ).toBe(401);

    // STAFF: can view inventory & movements WITHOUT cost fields; blocked from adjustments & min-stock edits
    setSessionForUser(ctx.staff);
    const staffInvRes = await inventoryGet(
      new NextRequest("http://localhost/api/inventory")
    );
    expect(staffInvRes.status).toBe(200);
    const staffInv = await staffInvRes.json();
    expect(staffInv.summary.totalCostValuationPaise).toBeUndefined();
    expect(staffInv.summary.totalWholesaleValuationPaise).toBeGreaterThan(0);
    expect(staffInv.products[0].costValuationPaise).toBeUndefined();
    expect(staffInv.products[0].colorGroups[0].variants[0].costPricePaise).toBeUndefined();

    const staffDetailRes = await inventoryProductGet(
      new NextRequest(`http://localhost/api/inventory/${ctx.style._id}`),
      { params: Promise.resolve({ id: ctx.style._id.toString() }) }
    );
    expect(staffDetailRes.status).toBe(200);
    const staffDetail = await staffDetailRes.json();
    expect(staffDetail.product.costValuationPaise).toBeUndefined();
    expect(staffDetail.movements[0].unitCostPaise).toBeUndefined();
    expect(staffDetail.movements[0].totalValuePaise).toBeUndefined();

    const staffAdjustRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: targetVariantId,
          adjustmentAction: "INCREASE_SELLABLE",
          quantity: 1,
          reason: "Unauthorized test",
          confirmAdjustment: true,
        }),
      })
    );
    expect(staffAdjustRes.status).toBe(403);

    const staffMinRes = await minStockPatch(
      new NextRequest(
        `http://localhost/api/inventory/variants/${targetVariantId}/min-stock`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minStockLevel: 5 }),
        }
      ),
      { params: Promise.resolve({ id: targetVariantId }) }
    );
    expect(staffMinRes.status).toBe(403);

    // ACCOUNTANT: can view cost valuations on GET, blocked (403) from modifying stock or min levels
    setSessionForUser(ctx.accountant);
    const acctInvRes = await inventoryGet(
      new NextRequest("http://localhost/api/inventory")
    );
    expect(acctInvRes.status).toBe(200);
    const acctInv = await acctInvRes.json();
    expect(acctInv.summary.totalCostValuationPaise).toBe(1852000);

    const acctAdjustRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: targetVariantId,
          adjustmentAction: "INCREASE_SELLABLE",
          quantity: 1,
          reason: "Accountant unauthorized test",
          confirmAdjustment: true,
        }),
      })
    );
    expect(acctAdjustRes.status).toBe(403);
  });

  it("validates stock adjustment modal inputs cleanly with inline messages and current stock context", () => {
    // 1. Empty and zero quantities
    const emptyQty = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "INCREASE_SELLABLE",
      quantityRaw: "",
      currentSellable: 5,
      currentDefective: 2,
      reason: "Physical count check",
      confirmAdjustment: true,
    });
    expect(emptyQty.valid).toBe(false);
    expect(emptyQty.quantityError).toContain("at least 1 piece");

    const zeroQty = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "INCREASE_SELLABLE",
      quantityRaw: "0",
      currentSellable: 5,
      currentDefective: 2,
      reason: "Physical count check",
      confirmAdjustment: true,
    });
    expect(zeroQty.valid).toBe(false);
    expect(zeroQty.quantityError).toContain("at least 1 piece");

    // 2. Negative sellable guard includes current sellable stock
    const negSellable = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "DECREASE_SELLABLE",
      quantityRaw: "8",
      currentSellable: 5,
      currentDefective: 2,
      reason: "Shrinkage write-down",
      confirmAdjustment: true,
    });
    expect(negSellable.valid).toBe(false);
    expect(negSellable.wouldGoNegative).toBe(true);
    expect(negSellable.quantityError).toContain("5 sellable pcs");
    expect(negSellable.firstErrorTitle).toBe("Negative stock not permitted");

    // 3. Negative defective guard includes current defective stock
    const negDefective = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "RESTORE_DEFECTIVE",
      quantityRaw: "4",
      currentSellable: 5,
      currentDefective: 2,
      reason: "Re-ironed repaired pieces",
      confirmAdjustment: true,
    });
    expect(negDefective.valid).toBe(false);
    expect(negDefective.wouldGoNegative).toBe(true);
    expect(negDefective.quantityError).toContain("2 defective pcs");

    // 4. Reason helper length & threshold transition (3/5 -> 5+)
    const shortReason = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "INCREASE_SELLABLE",
      quantityRaw: "2",
      currentSellable: 5,
      currentDefective: 2,
      reason: "abc",
      confirmAdjustment: true,
    });
    expect(shortReason.valid).toBe(false);
    expect(shortReason.reasonLength).toBe(3);
    expect(shortReason.reasonError).toContain("3/5 minimum characters");

    const validReason = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "INCREASE_SELLABLE",
      quantityRaw: "2",
      currentSellable: 5,
      currentDefective: 2,
      reason: "abcde",
      confirmAdjustment: true,
    });
    expect(validReason.valid).toBe(true);
    expect(validReason.reasonLength).toBe(5);
    expect(validReason.reasonError).toBeNull();

    // 5. Confirmation checkbox hint when unticked
    const unticked = validateStockAdjustmentInput({
      hasVariant: true,
      adjustmentAction: "WRITE_OFF_DEFECTIVE",
      quantityRaw: "1",
      currentSellable: 5,
      currentDefective: 2,
      reason: "Permanent fabric damage",
      confirmAdjustment: false,
    });
    expect(unticked.valid).toBe(false);
    expect(unticked.confirmError).toBe("Tick to confirm this adjustment");
    expect(unticked.firstErrorTitle).toBe("Confirmation required");
  });

  it("assigns unique sequential referenceNumbers across rapid stock adjustments without timestamp collisions", async () => {
    const ctx = await seedInventoryTestContext();
    setSessionForUser(ctx.admin);
    const variantId = ctx.blackVariants[0]._id.toString();

    for (let i = 0; i < 4; i += 1) {
      const res = await inventoryAdjustPost(
        new Request("http://localhost/api/inventory/adjust", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productVariantId: variantId,
            adjustmentAction: i % 2 === 0 ? "INCREASE_SELLABLE" : "DECREASE_SELLABLE",
            quantity: 1,
            reason: `Rapid sequence check #${i + 1}`,
            confirmAdjustment: true,
          }),
        })
      );
      expect(res.status).toBe(200);
    }

    const dmgRes = await inventoryAdjustPost(
      new Request("http://localhost/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productVariantId: variantId,
          adjustmentAction: "MARK_DAMAGED",
          quantity: 1,
          reason: "Unique DMG sequence test",
          confirmAdjustment: true,
        }),
      })
    );
    expect(dmgRes.status).toBe(200);

    const movements = await StockMovement.find({
      productVariantId: ctx.blackVariants[0]._id,
      referenceType: "STOCK_ADJUSTMENT",
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();

    const sellableRefs = movements
      .filter((m) => m.referenceNumber?.startsWith("ADJ-"))
      .map((m) => m.referenceNumber as string);
    expect(sellableRefs).toHaveLength(4);
    expect(new Set(sellableRefs).size).toBe(4);
    for (const ref of sellableRefs) {
      expect(ref).toMatch(/^ADJ-\d{4}-\d{4,}$/);
    }

    const dmgRefs = movements
      .filter((m) => m.referenceNumber?.startsWith("DMG-"))
      .map((m) => m.referenceNumber as string);
    expect(dmgRefs.length).toBeGreaterThanOrEqual(2);
    expect(dmgRefs[0]).toMatch(/^DMG-\d{4}-\d{4,}$/);
  });
});
