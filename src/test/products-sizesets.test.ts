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
import { StockMovement } from "@/models/StockMovement";
import { AuditLog } from "@/models/AuditLog";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import {
  GET as productsGet,
  POST as productsPost,
} from "@/app/api/products/route";
import {
  GET as productDetailGet,
  PATCH as productPatch,
  DELETE as productDelete,
} from "@/app/api/products/[id]/route";
import { PATCH as productArchivePatch } from "@/app/api/products/[id]/archive/route";
import {
  GET as sizeSetsGet,
  POST as sizeSetsPost,
} from "@/app/api/size-sets/route";
import {
  GET as sizeSetDetailGet,
  PATCH as sizeSetPatch,
  DELETE as sizeSetDelete,
} from "@/app/api/size-sets/[id]/route";
import { PATCH as sizesSettingsPatch } from "@/app/api/settings/sizes/route";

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

async function seedAdminAndStaff() {
  await dbConnect();
  const [adminHash, staffHash] = await Promise.all([
    hashPassword("AdminPass@123"),
    hashPassword("StaffPass@123"),
  ]);
  const [admin, staff] = await Promise.all([
    User.create({
      username: `admin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: "VastraFlow Admin",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    }),
    User.create({
      username: `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: "Counter Staff",
      passwordHash: staffHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    }),
  ]);
  return { admin, staff };
}

beforeEach(() => {
  mockSessionHolder.value = null;
});

describe("Product Catalog, Variant SKU Matrix, Configurable Sizes & Size Set Management", () => {
  it("uses configurable default sizes ['S','M','L','XL','XXL','3XL'] and restricts size settings updates to ADMIN", async () => {
    const { admin, staff } = await seedAdminAndStaff();
    const initialSettings = await getShopSettings();
    expect(initialSettings.defaultSizes).toEqual([
      "S",
      "M",
      "L",
      "XL",
      "XXL",
      "3XL",
    ]);

    // STAFF cannot modify configurable sizes
    setSessionForUser(staff);
    const deniedRes = await sizesSettingsPatch(
      new Request("http://localhost/api/settings/sizes", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ defaultSizes: ["M", "L", "XL"] }),
      })
    );
    expect(deniedRes.status).toBe(403);

    // ADMIN updates configurable sizes
    setSessionForUser(admin);
    const okRes = await sizesSettingsPatch(
      new Request("http://localhost/api/settings/sizes", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          defaultSizes: ["s", "m", "l", "xl", "xxl", "3xl", "4xl"],
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const updatedData = await okRes.json();
    expect(updatedData.defaultSizes).toEqual([
      "S",
      "M",
      "L",
      "XL",
      "XXL",
      "3XL",
      "4XL",
    ]);

    const persisted = await getShopSettings();
    expect(persisted.defaultSizes).toContain("4XL");
  });

  it("creates product with colours, size-wise variants, opening stock movements, and blocks duplicate SKUs", async () => {
    const { admin } = await seedAdminAndStaff();
    setSessionForUser(admin);

    // Valid Linen Shirt LN001 payload
    const createRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Linen Shirt",
          styleCode: "LN001",
          fabricType: "Linen",
          fabricDescription: "Pure breathable European linen casual shirt",
          referenceImageUrl: "https://cdn.example.com/shirts/ln001.jpg",
          status: "ACTIVE",
          category: "Linen",
          sleeveType: "FULL_SLEEVE",
          fitType: "REGULAR_FIT",
          hsnCode: "6205",
          gstRate: 5,
          colors: ["Black", "White"],
          variants: [
            {
              color: "Black",
              size: "S",
              sku: "LN001-BLK-S",
              openingStock: 20,
              unitCost: 250,
              wholesalePrice: 300,
              minStockLevel: 5,
            },
            {
              color: "Black",
              size: "M",
              sku: "LN001-BLK-M",
              openingStock: 30,
              unitCost: 260,
              wholesalePrice: 320,
              minStockLevel: 5,
            },
            {
              color: "Black",
              size: "L",
              sku: "LN001-BLK-L",
              openingStock: 30,
              unitCost: 270,
              wholesalePrice: 340,
              minStockLevel: 5,
            },
            {
              color: "Black",
              size: "XL",
              sku: "LN001-BLK-XL",
              openingStock: 20,
              unitCost: 280,
              wholesalePrice: 360,
              minStockLevel: 5,
            },
            {
              color: "Black",
              size: "XXL",
              sku: "LN001-BLK-XXL",
              openingStock: 15,
              unitCost: 290,
              wholesalePrice: 380,
              minStockLevel: 5,
            },
            {
              color: "White",
              size: "M",
              sku: "LN001-WHT-M",
              openingStock: 10,
              unitCost: 260,
              wholesalePrice: 320,
              minStockLevel: 5,
            },
          ],
        }),
      })
    );

    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    const product = createdJson.product;
    expect(product.styleCode).toBe("LN001");
    expect(product.fabricType).toBe("Linen");
    expect(product.referenceImageUrl).toBe(
      "https://cdn.example.com/shirts/ln001.jpg"
    );
    expect(product.variants).toHaveLength(6);
    expect(product.totalStockPieces).toBe(125);

    // Check size ordering follows apparel progression (S -> M -> L -> XL -> XXL)
    const blackSizes = product.variants
      .filter((v: { color: string }) => v.color === "Black")
      .map((v: { size: string }) => v.size);
    expect(blackSizes).toEqual(["S", "M", "L", "XL", "XXL"]);

    // Verify StockMovements created atomically for opening stock
    const movements = await StockMovement.find({
      productStyleId: new Types.ObjectId(product._id),
      movementType: "OPENING_STOCK",
    }).lean();
    expect(movements).toHaveLength(6);
    const blackSMove = movements.find((m) => m.skuLabel === "LN001-BLK-S");
    expect(blackSMove?.quantityDelta).toBe(20);
    expect(blackSMove?.balanceAfter).toBe(20);
    expect(blackSMove?.unitCostPaise).toBe(25000);
    expect(blackSMove?.totalValuePaise).toBe(500000);

    // Verify AuditLog recorded
    const logs = await AuditLog.find({
      entityType: "PRODUCT_STYLE",
      action: "PRODUCT_CREATED",
    }).lean();
    expect(logs).toHaveLength(1);

    // Reject duplicate SKU within the same payload -> 409
    const intraDupRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Oxford Shirt",
          styleCode: "OX001",
          fabricType: "Oxford",
          colors: ["Black", "Navy"],
          variants: [
            {
              color: "Black",
              size: "M",
              sku: "SAME-SKU-01",
              openingStock: 5,
              unitCost: 200,
              wholesalePrice: 300,
            },
            {
              color: "Navy",
              size: "M",
              sku: "SAME-SKU-01",
              openingStock: 5,
              unitCost: 200,
              wholesalePrice: 300,
            },
          ],
        }),
      })
    );
    expect(intraDupRes.status).toBe(409);

    // Reject duplicate SKU against another existing product -> 409
    const dbDupRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Another Shirt",
          styleCode: "LN002",
          fabricType: "Linen",
          colors: ["Black"],
          variants: [
            {
              color: "Black",
              size: "S",
              sku: "LN001-BLK-S",
              openingStock: 0,
              unitCost: 200,
              wholesalePrice: 300,
            },
          ],
        }),
      })
    );
    expect(dbDupRes.status).toBe(409);
    expect(await ProductStyle.countDocuments({ styleCode: "LN002" })).toBe(0);
  });

  it("blocks silent stock tampering on product edit while allowing price edits that recalculate linked SizeSets live", async () => {
    const { admin, staff } = await seedAdminAndStaff();
    setSessionForUser(admin);

    const createRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Twill Formal",
          styleCode: "TW101",
          fabricType: "Twill Cotton",
          colors: ["Black"],
          variants: [
            {
              color: "Black",
              size: "S",
              sku: "TW101-BLK-S",
              openingStock: 10,
              unitCost: 250,
              wholesalePrice: 300,
            },
            {
              color: "Black",
              size: "M",
              sku: "TW101-BLK-M",
              openingStock: 7,
              unitCost: 260,
              wholesalePrice: 320,
            },
            {
              color: "Black",
              size: "L",
              sku: "TW101-BLK-L",
              openingStock: 12,
              unitCost: 270,
              wholesalePrice: 340,
            },
            {
              color: "Black",
              size: "XL",
              sku: "TW101-BLK-XL",
              openingStock: 9,
              unitCost: 280,
              wholesalePrice: 360,
            },
          ],
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { product } = await createRes.json();

    // Create a multi-qty discounted Size Set via POST /api/size-sets:
    // S=1 (300), M=2 (640), L=2 (680), XL=1 (360) => total 6 shirts = ₹1,980 (198000 paise)
    // Fixed discount ₹80 => final ₹1,900 (190000 paise)
    // Stock: S(10/1=10), M(7/2=3), L(12/2=6), XL(9/1=9) => availableCompleteSets = 3, limitingSize = "M"
    const setRes = await sizeSetsPost(
      new Request("http://localhost/api/size-sets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: product._id,
          color: "Black",
          name: "Middle Heavy 6-Pc Pack",
          code: "TW101-BLK-M6",
          items: [
            { size: "S", qty: 1 },
            { size: "M", qty: 2 },
            { size: "L", qty: 2 },
            { size: "XL", qty: 1 },
          ],
          discountType: "FIXED",
          discountValue: 80,
          isDefault: true,
          isActive: true,
        }),
      })
    );
    expect(setRes.status).toBe(201);
    const createdSetJson = await setRes.json();
    const sizeSet = createdSetJson.sizeSet;
    expect(sizeSet.totalShirtsPerSet).toBe(6);
    expect(sizeSet.calculatedSetPricePaise).toBe(198000);
    expect(sizeSet.discountAmountPaise).toBe(8000);
    expect(sizeSet.finalSetPricePaise).toBe(190000);
    expect(sizeSet.availableCompleteSets).toBe(3);
    expect(sizeSet.limitingSize).toBe("M");

    // Reject discount exceeding calculated set price
    const badDiscountRes = await sizeSetsPost(
      new Request("http://localhost/api/size-sets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: product._id,
          color: "Black",
          name: "Invalid Discount Pack",
          code: "TW101-BLK-BAD",
          items: [{ size: "S", qty: 1 }],
          discountType: "FIXED",
          discountValue: 999,
        }),
      })
    );
    expect(badDiscountRes.status).toBe(400);

    // Reject duplicate SizeSet name/code for same (product, color) -> 409
    const dupSetRes = await sizeSetsPost(
      new Request("http://localhost/api/size-sets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: product._id,
          color: "Black",
          name: "Middle Heavy 6-Pc Pack",
          code: "TW101-BLK-OTHER",
          items: [{ size: "S", qty: 1 }],
        }),
      })
    );
    expect(dupSetRes.status).toBe(409);

    // Verify trying to remove variant M when it's used inside active SizeSet is blocked (400)
    const removeUsedSizeRes = await productPatch(
      new NextRequest(`http://localhost/api/products/${product._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode: "TW101",
          name: "Twill Formal",
          colors: ["Black"],
          variants: product.variants
            .filter((v: { size: string }) => v.size !== "M")
            .map((v: { _id: string; color: string; size: string; sku: string }) => ({
              _id: v._id,
              color: v.color,
              size: v.size,
              sku: v.sku,
              unitCost: 250,
              wholesalePrice: 300,
            })),
        }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(removeUsedSizeRes.status).toBe(400);

    // Attempt to tamper with currentStock on PATCH /api/products/[id] -> 400
    const tamperCurrentStockRes = await productPatch(
      new NextRequest(`http://localhost/api/products/${product._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode: "TW101",
          name: "Twill Formal",
          colors: ["Black"],
          variants: product.variants.map(
            (v: {
              _id: string;
              color: string;
              size: string;
              sku: string;
            }) => ({
              _id: v._id,
              color: v.color,
              size: v.size,
              sku: v.sku,
              currentStock: 999,
              unitCost: 250,
              wholesalePrice: 300,
            })
          ),
        }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(tamperCurrentStockRes.status).toBe(400);

    // Attempt to supply openingStock for an existing variant on PATCH -> 400
    const tamperOpeningStockRes = await productPatch(
      new NextRequest(`http://localhost/api/products/${product._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode: "TW101",
          name: "Twill Formal",
          colors: ["Black"],
          variants: product.variants.map(
            (v: {
              _id: string;
              color: string;
              size: string;
              sku: string;
            }) => ({
              _id: v._id,
              color: v.color,
              size: v.size,
              sku: v.sku,
              openingStock: 500,
              unitCost: 250,
              wholesalePrice: 300,
            })
          ),
        }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(tamperOpeningStockRes.status).toBe(400);

    // Valid edit: change M wholesale price from ₹320 -> ₹350 and omit `sizeSets`
    // Existing SizeSets MUST be preserved AND dynamically recalculated!
    const validEditRes = await productPatch(
      new NextRequest(`http://localhost/api/products/${product._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode: "TW101",
          name: "Twill Formal Pro",
          fabricType: "Twill Cotton",
          status: "ACTIVE",
          colors: ["Black"],
          variants: product.variants.map(
            (v: {
              _id: string;
              color: string;
              size: string;
              sku: string;
              costPricePaise: number;
              wholesaleRatePaise: number;
              minStockLevel: number;
            }) => ({
              _id: v._id,
              color: v.color,
              size: v.size,
              sku: v.sku,
              unitCost: v.costPricePaise / 100,
              wholesalePrice:
                v.size === "M" ? 350 : v.wholesaleRatePaise / 100,
              minStockLevel: v.minStockLevel,
            })
          ),
        }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(validEditRes.status).toBe(200);
    const editedJson = await validEditRes.json();
    expect(editedJson.product.name).toBe("Twill Formal Pro");
    expect(editedJson.product.totalStockPieces).toBe(38); // Stock untouched!
    expect(editedJson.product.sizeSets).toHaveLength(1);
    // Old calculated = 198000; M rate went up by ₹30 × 2 pcs = +₹60 (+6000 paise) -> 204000 paise!
    expect(editedJson.product.sizeSets[0].calculatedSetPricePaise).toBe(204000);
    expect(editedJson.product.sizeSets[0].finalSetPricePaise).toBe(196000);

    // Also verify GET /api/size-sets/[id] returns recalculated price
    const freshSetRes = await sizeSetDetailGet(
      new NextRequest(`http://localhost/api/size-sets/${sizeSet._id}`),
      { params: Promise.resolve({ id: sizeSet._id }) }
    );
    expect(freshSetRes.status).toBe(200);
    const freshSetJson = await freshSetRes.json();
    expect(freshSetJson.sizeSet.calculatedSetPricePaise).toBe(204000);
    expect(freshSetJson.sizeSet.finalSetPricePaise).toBe(196000);

    // Test percentage discount calculation (10% of ₹2,040 = ₹204 discount -> ₹1,836)
    const percentRes = await sizeSetPatch(
      new NextRequest(`http://localhost/api/size-sets/${sizeSet._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: product._id,
          color: "Black",
          name: "Middle Heavy 6-Pc Pack",
          code: "TW101-BLK-M6",
          items: [
            { size: "S", qty: 1 },
            { size: "M", qty: 2 },
            { size: "L", qty: 2 },
            { size: "XL", qty: 1 },
          ],
          discountType: "PERCENT",
          discountValue: 10,
          isDefault: true,
          isActive: true,
        }),
      }),
      { params: Promise.resolve({ id: sizeSet._id }) }
    );
    expect(percentRes.status).toBe(200);
    const pctJson = await percentRes.json();
    expect(pctJson.sizeSet.discountAmountPaise).toBe(20400);
    expect(pctJson.sizeSet.finalSetPricePaise).toBe(183600);

    // Verify STAFF sees size sets and wholesale pricing WITHOUT costPricePaise, and gets 403 on mutations
    setSessionForUser(staff);
    const staffDetailRes = await productDetailGet(
      new NextRequest(`http://localhost/api/products/${product._id}`),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(staffDetailRes.status).toBe(200);
    const staffDetailJson = await staffDetailRes.json();
    for (const v of staffDetailJson.product.variants) {
      expect(v.costPricePaise).toBeUndefined();
      expect(typeof v.wholesaleRatePaise).toBe("number");
    }

    const staffListRes = await productsGet(
      new NextRequest("http://localhost/api/products?color=Black&size=M")
    );
    expect(staffListRes.status).toBe(200);
    const staffListJson = await staffListRes.json();
    expect(staffListJson.products).toHaveLength(1);
    expect(staffListJson.products[0].variants[0].costPricePaise).toBeUndefined();

    const staffSetsRes = await sizeSetsGet(
      new NextRequest(`http://localhost/api/size-sets?productStyleId=${product._id}`)
    );
    expect(staffSetsRes.status).toBe(200);
    const staffSetsJson = await staffSetsRes.json();
    expect(staffSetsJson.sizeSets).toHaveLength(1);

    const staffDeniedSetRes = await sizeSetsPost(
      new Request("http://localhost/api/size-sets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productStyleId: product._id,
          color: "Black",
          name: "Unauthorized Pack",
          code: "UNAUTH",
          items: [{ size: "S", qty: 1 }],
        }),
      })
    );
    expect(staffDeniedSetRes.status).toBe(403);
  });

  it("supports soft archiving/restoring products and pausing/soft-deleting SizeSets cleanly", async () => {
    const { admin } = await seedAdminAndStaff();
    setSessionForUser(admin);

    const createRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Indigo Checks Shirt",
          styleCode: "IND01",
          fabricType: "Cotton Checks",
          colors: ["Indigo"],
          variants: [
            {
              color: "Indigo",
              size: "M",
              sku: "IND01-IND-M",
              openingStock: 12,
              unitCost: 240,
              wholesalePrice: 360,
            },
            {
              color: "Indigo",
              size: "L",
              sku: "IND01-IND-L",
              openingStock: 10,
              unitCost: 250,
              wholesalePrice: 380,
            },
          ],
          sizeSets: [
            {
              name: "Standard 2-Pc",
              code: "IND01-SET",
              items: [
                { size: "M", qty: 1 },
                { size: "L", qty: 1 },
              ],
              isDefault: true,
            },
          ],
        }),
      })
    );
    const { product } = await createRes.json();
    const setId = product.sizeSets[0]._id;
    expect(product.availableCompleteSets).toBe(10);

    // Archive product via dedicated endpoint
    const archiveRes = await productArchivePatch(
      new NextRequest(`http://localhost/api/products/${product._id}/archive`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "ARCHIVE" }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(archiveRes.status).toBe(200);
    const archivedJson = await archiveRes.json();
    expect(archivedJson.product.status).toBe("ARCHIVED");
    expect(archivedJson.product.availableCompleteSets).toBe(0);

    // Verify ProductStyle and ProductVariant rows are preserved in DB (not hard-deleted)
    expect(await ProductStyle.countDocuments({ _id: product._id })).toBe(1);
    expect(await ProductVariant.countDocuments({ productStyleId: product._id })).toBe(2);

    // Restore product
    const restoreRes = await productArchivePatch(
      new NextRequest(`http://localhost/api/products/${product._id}/archive`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "RESTORE" }),
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(restoreRes.status).toBe(200);
    const restoredJson = await restoreRes.json();
    expect(restoredJson.product.status).toBe("ACTIVE");
    expect(restoredJson.product.availableCompleteSets).toBe(10);

    // Pause SizeSet via PATCH toggle
    const pauseRes = await sizeSetPatch(
      new NextRequest(`http://localhost/api/size-sets/${setId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: setId }) }
    );
    expect(pauseRes.status).toBe(200);
    const pausedJson = await pauseRes.json();
    expect(pausedJson.sizeSet.isActive).toBe(false);

    // Soft-delete SizeSet
    const delSetRes = await sizeSetDelete(
      new NextRequest(`http://localhost/api/size-sets/${setId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: setId }) }
    );
    expect(delSetRes.status).toBe(200);
    const deletedDoc = await SizeSet.findById(setId).lean();
    expect(deletedDoc?.isDeleted).toBe(true);

    // DELETE /api/products/[id] archives softly too
    const softDelProdRes = await productDelete(
      new NextRequest(`http://localhost/api/products/${product._id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: product._id }) }
    );
    expect(softDelProdRes.status).toBe(200);
    const softDelProdJson = await softDelProdRes.json();
    expect(softDelProdJson.product.status).toBe("ARCHIVED");
  });

  it("allows direct audited stock adjustment on PATCH /api/products/[id] via adjustedStock while preserving inline Size Set creation", async () => {
    const { admin } = await seedAdminAndStaff();
    setSessionForUser(admin);

    // 1. Create a new product WITH inline Size Set in one single POST payload
    const createRes = await productsPost(
      new Request("http://localhost/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Oxford Sleeve Pattern",
          styleCode: "OSP01",
          fabricType: "Cotton Oxford",
          colors: ["Black"],
          variants: [
            {
              color: "Black",
              size: "M",
              sku: "OSP01-BLK-M",
              openingStock: 5,
              unitCost: 260,
              wholesalePrice: 320,
            },
            {
              color: "Black",
              size: "L",
              sku: "OSP01-BLK-L",
              openingStock: 5,
              unitCost: 260,
              wholesalePrice: 320,
            },
            {
              color: "Black",
              size: "XL",
              sku: "OSP01-BLK-XL",
              openingStock: 5,
              unitCost: 260,
              wholesalePrice: 320,
            },
          ],
          sizeSets: [
            {
              name: "Standard Set",
              code: "OSP01-BLK-STD",
              color: "Black",
              items: [
                { size: "M", qty: 1 },
                { size: "L", qty: 1 },
                { size: "XL", qty: 1 },
              ],
              isDefault: true,
            },
          ],
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).product;
    expect(created.sizeSets).toHaveLength(1);
    expect(created.availableCompleteSets).toBe(5);

    // 2. Directly edit stock on existing variants via PATCH (+3 on M -> 8, -2 on L -> 3)
    const editRes = await productPatch(
      new NextRequest(`http://localhost/api/products/${created._id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          styleCode: "OSP01",
          name: "Oxford Sleeve Pattern",
          fabricType: "Cotton Oxford",
          status: "ACTIVE",
          colors: ["Black"],
          variants: created.variants.map(
            (v: {
              _id: string;
              color: string;
              size: string;
              sku: string;
              costPricePaise: number;
              wholesaleRatePaise: number;
              minStockLevel: number;
              currentStock: number;
            }) => ({
              _id: v._id,
              color: v.color,
              size: v.size,
              sku: v.sku,
              adjustedStock:
                v.size === "M" ? 8 : v.size === "L" ? 3 : v.currentStock,
              unitCost: v.costPricePaise / 100,
              wholesalePrice: v.wholesaleRatePaise / 100,
              minStockLevel: v.minStockLevel,
            })
          ),
        }),
      }),
      { params: Promise.resolve({ id: created._id }) }
    );
    expect(editRes.status).toBe(200);
    const edited = (await editRes.json()).product;

    // 8 + 3 + 5 = 16 total pcs; complete sets now limited by L=3
    expect(edited.totalStockPieces).toBe(16);
    expect(edited.availableCompleteSets).toBe(3);

    // Verify atomic ADJUSTMENT_IN (+3) and ADJUSTMENT_OUT (-2) movements were logged
    const adjMovements = await StockMovement.find({
      productStyleId: new Types.ObjectId(created._id),
      referenceType: "STOCK_ADJUSTMENT",
    }).lean();
    expect(adjMovements).toHaveLength(2);
    const mvIn = adjMovements.find((m) => m.skuLabel === "OSP01-BLK-M");
    const mvOut = adjMovements.find((m) => m.skuLabel === "OSP01-BLK-L");
    expect(mvIn?.movementType).toBe("ADJUSTMENT_IN");
    expect(mvIn?.quantityDelta).toBe(3);
    expect(mvIn?.balanceAfter).toBe(8);
    expect(mvIn?.referenceNumber).toMatch(/^ADJ-\d{4}-\d{4,}$/);

    expect(mvOut?.movementType).toBe("ADJUSTMENT_OUT");
    expect(mvOut?.quantityDelta).toBe(-2);
    expect(mvOut?.balanceAfter).toBe(3);
    expect(mvOut?.referenceNumber).toMatch(/^ADJ-\d{4}-\d{4,}$/);
  });
});
