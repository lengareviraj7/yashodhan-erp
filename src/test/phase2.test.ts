import { describe, it, expect } from "vitest";
import { dbConnect, withTransaction } from "@/lib/db";
import { User, hashPassword } from "@/models/User";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { RawMaterial } from "@/models/RawMaterial";
import { Supplier } from "@/models/Supplier";
import { FabricPurchase } from "@/models/FabricPurchase";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { StockMovement } from "@/models/StockMovement";
import { getNextSequence } from "@/models/InvoiceCounter";
import {
  computeProductSizeSets,
  normalizeAndValidateProductSizes,
  calculateFabricPurchaseLinePaise,
  calculateFabricPurchaseTotalsPaise,
} from "@/lib/domain/product-pricing";
import {
  hydrateProducts,
  upsertNormalizedProduct,
} from "@/services/product.service";
import { ShopSettings } from "@/models/ShopSettings";

async function createActor() {
  const passwordHash = await hashPassword("Pass@12345");
  return User.create({
    username: `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: "Test Manager",
    passwordHash,
    role: "MANAGER",
    isActive: true,
  });
}

describe("Phase 2 — Normalized Product Variants, Size Sets (in Paise) & Fabric Supply", () => {
  it("stores ProductStyle, unique-SKU ProductVariants, and color-linked SizeSets in integer paise", async () => {
    await dbConnect();
    const actor = await createActor();

    const product = await withTransaction(async (session) =>
      upsertNormalizedProduct({
        actorId: actor._id,
        session,
        input: {
          styleCode: "YSH-101",
          name: "Oxford Formal Shirt",
          category: "Formal",
          fabricType: "Oxford Cotton",
          sleeveType: "FULL_SLEEVE",
          fitType: "REGULAR_FIT",
          hsnCode: "6205",
          gstRate: 5,
          colors: ["White", "Sky Blue"],
          sizes: [
            { size: "S", wholesalePrice: 400, mrp: 799, estimatedCost: 260 },
            { size: "M", wholesalePrice: 420, mrp: 849, estimatedCost: 270 },
            { size: "L", wholesalePrice: 440, mrp: 899, estimatedCost: 280 },
            { size: "XL", wholesalePrice: 460, mrp: 949, estimatedCost: 295 },
            { size: "XXL", wholesalePrice: 480, mrp: 999, estimatedCost: 310 },
          ],
          sizeSets: [
            {
              name: "Standard 5-Pc Set",
              code: "STD-5",
              items: [
                { size: "S", qty: 1 },
                { size: "M", qty: 1 },
                { size: "L", qty: 1 },
                { size: "XL", qty: 1 },
                { size: "XXL", qty: 1 },
              ],
              isDefault: true,
            },
          ],
          isActive: true,
        },
      })
    );

    expect(await ProductStyle.countDocuments()).toBe(1);
    // 2 colors x 5 sizes = 10 unique SKU variants
    expect(await ProductVariant.countDocuments()).toBe(10);
    // 1 separate SizeSet per color = 2 SizeSet records
    expect(await SizeSet.countDocuments()).toBe(2);

    const whiteSet = product.sizeSets.find((s) => s.color === "White");
    expect(whiteSet).toBeTruthy();
    expect(whiteSet?.totalShirtsPerSet).toBe(5);
    // 400 + 420 + 440 + 460 + 480 = ₹2200 = 220000 paise
    expect(whiteSet?.computedSetPricePaise).toBe(220000);

    const skyM = product.variants.find(
      (v) => v.color === "Sky Blue" && v.size === "M"
    );
    expect(skyM?.sku).toBe("YSH-101-SKYBLUE-M");
    expect(skyM?.wholesaleRatePaise).toBe(42000);
    expect(skyM?.costPricePaise).toBe(27000);
  });

  it("rejects size sets referencing inactive or undefined sizes", () => {
    const sizes = normalizeAndValidateProductSizes([
      { size: "38", wholesalePrice: 400 },
      { size: "40", wholesalePrice: 420 },
    ]);

    expect(() =>
      computeProductSizeSets(sizes, [
        {
          name: "Bad Set",
          code: "BAD-1",
          items: [{ size: "46", qty: 1 }],
        },
      ])
    ).toThrow(/not an active size/i);
  });

  it("records fabric purchase atomically in integer paise with stock movement and supplier ledger", async () => {
    await dbConnect();
    const actor = await createActor();

    const { purchase, mat, sup } = await withTransaction(async (session) => {
      const [supDoc] = await Supplier.create(
        [
          {
            name: "Bhiwandi Textile Mills",
            partyType: "FABRIC_SUPPLIER",
            stateCode: "27",
            openingBalancePaise: 500000, // ₹5,000.00
            outstandingPayablePaise: 500000,
            createdBy: actor._id,
          },
        ],
        { session }
      );

      const [matDoc] = await RawMaterial.create(
        [
          {
            code: "FAB-TWL-SKY",
            name: "60x60 Twill Sky Blue",
            materialType: "FABRIC",
            unit: "METER",
            currentStock: 100,
            avgCostPerUnitPaise: 12000, // ₹120.00
            lastPurchaseRatePaise: 12000,
            gstRate: 5,
            createdBy: actor._id,
          },
        ],
        { session }
      );

      const ratePaise = 15000; // ₹150.00
      const line = calculateFabricPurchaseLinePaise({
        quantity: 200,
        ratePerUnitPaise: ratePaise,
        gstRate: 5,
        isInterState: false,
      });
      // 200 * 15000 = 30,00,000 paise (₹30,000); 5% GST = 1,50,000 => 31,50,000 paise (₹31,500)
      const totals = calculateFabricPurchaseTotalsPaise([line]);

      const prevStock = matDoc.currentStock;
      const newStock = prevStock + 200; // 300m
      // Weighted avg cost: (100*12000 + 200*15000)/300 = 14000 paise (₹140.00)
      matDoc.currentStock = newStock;
      matDoc.avgCostPerUnitPaise = Math.round(
        (prevStock * matDoc.avgCostPerUnitPaise + 200 * ratePaise) / newStock
      );
      matDoc.lastPurchaseRatePaise = ratePaise;
      await matDoc.save({ session });

      const purNo = await getNextSequence("FABRIC_PURCHASE", "PUR", session);
      const paidPaise = 1150000; // ₹11,500.00
      const [purDoc] = await FabricPurchase.create(
        [
          {
            purchaseNumber: purNo,
            supplierId: supDoc._id,
            supplierName: supDoc.name,
            purchaseDate: new Date(),
            isInterState: false,
            items: [
              {
                rawMaterialId: matDoc._id,
                code: matDoc.code,
                materialName: matDoc.name,
                unit: matDoc.unit,
                hsnCode: matDoc.hsnCode,
                quantity: 200,
                ratePerUnitPaise: ratePaise,
                gstRate: 5,
                ...line,
              },
            ],
            ...totals,
            paidAmountPaise: paidPaise,
            paymentMode: "BANK_TRANSFER",
            balancePayablePaise: totals.grandTotalPaise - paidPaise,
            status: "POSTED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      await StockMovement.create(
        [
          {
            itemType: "RAW_MATERIAL",
            rawMaterialId: matDoc._id,
            skuLabel: matDoc.code,
            movementType: "PURCHASE_IN",
            quantityDelta: 200,
            balanceAfter: newStock,
            unit: matDoc.unit,
            unitCostPaise: ratePaise,
            totalValuePaise: line.taxableAmountPaise,
            referenceType: "FABRIC_PURCHASE",
            referenceId: purDoc._id,
            referenceNumber: purNo,
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      supDoc.totalBilledPaise += totals.grandTotalPaise;
      supDoc.totalPaidPaise += paidPaise;
      supDoc.outstandingPayablePaise =
        supDoc.openingBalancePaise +
        supDoc.totalBilledPaise -
        supDoc.totalPaidPaise;
      await supDoc.save({ session });

      await SupplierLedgerEntry.create(
        [
          {
            supplierId: supDoc._id,
            entryDate: new Date(),
            entryType: "FABRIC_PURCHASE",
            creditPaise: totals.grandTotalPaise,
            debitPaise: 0,
            runningBalancePaise: 500000 + totals.grandTotalPaise,
            referenceType: "FABRIC_PURCHASE",
            referenceId: purDoc._id,
            referenceNumber: purNo,
            description: `Purchase ${purNo}`,
            createdBy: actor._id,
          },
          {
            supplierId: supDoc._id,
            entryDate: new Date(),
            entryType: "SUPPLIER_PAYMENT",
            creditPaise: 0,
            debitPaise: paidPaise,
            runningBalancePaise: supDoc.outstandingPayablePaise,
            paymentMode: "BANK_TRANSFER",
            referenceType: "FABRIC_PURCHASE",
            referenceId: purDoc._id,
            referenceNumber: purNo,
            description: `Paid against ${purNo}`,
            createdBy: actor._id,
          },
        ],
        { session, ordered: true }
      );

      return { purchase: purDoc, mat: matDoc, sup: supDoc };
    });

    expect(purchase.grandTotalPaise).toBe(3150000);
    expect(purchase.balancePayablePaise).toBe(2000000);
    expect(mat.currentStock).toBe(300);
    expect(mat.avgCostPerUnitPaise).toBe(14000);
    // 500000 opening + 3150000 billed - 1150000 paid = 2500000 paise (₹25,000)
    expect(sup.outstandingPayablePaise).toBe(2500000);

    const movements = await StockMovement.find({ rawMaterialId: mat._id }).lean();
    expect(movements).toHaveLength(1);
    expect(movements[0].balanceAfter).toBe(300);
    expect(movements[0].unitCostPaise).toBe(15000);

    const ledger = await SupplierLedgerEntry.find({ supplierId: sup._id })
      .sort({ _id: 1 })
      .lean();
    expect(ledger).toHaveLength(2);
    expect(ledger[1].runningBalancePaise).toBe(2500000);
  });

  it("never permits negative raw material stock on deduction", async () => {
    await dbConnect();
    const mat = await RawMaterial.create({
      code: "FAB-LOW-01",
      name: "Linen Beige",
      unit: "METER",
      currentStock: 25,
      avgCostPerUnitPaise: 20000,
    });

    const deducted = await RawMaterial.findOneAndUpdate(
      { _id: mat._id, currentStock: { $gte: 40 } },
      { $inc: { currentStock: -40 } },
      { returnDocument: "after" }
    );

    expect(deducted).toBeNull();
    const fresh = await RawMaterial.findById(mat._id).lean();
    expect(fresh?.currentStock).toBe(25);
  });

  it("supports dynamic custom sleeve/fit/category/fabric/colour values and sorts variants by ShopSettings defaultSizes order", async () => {
    await dbConnect();
    const actor = await createActor();

    await ShopSettings.findOneAndUpdate(
      { key: "DEFAULT" },
      { $set: { key: "DEFAULT", defaultSizes: ["38", "40", "42", "FREE"] } },
      { upsert: true }
    );

    const saved = await withTransaction(async (session) =>
      upsertNormalizedProduct({
        actorId: actor._id,
        session,
        input: {
          styleCode: "DYN-501",
          name: "Custom Mandarin Shirt",
          category: "Indo Western",
          fabricType: "Slub Khadi",
          sleeveType: "THREE_QUARTER",
          fitType: "RELAXED_FIT",
          hsnCode: "6205",
          gstRate: 5,
          colors: ["Moss Green"],
          variants: [
            {
              color: "Moss Green",
              size: "FREE",
              unitCost: 310,
              wholesalePrice: 490,
              openingStock: 5,
            },
            {
              color: "Moss Green",
              size: "38",
              unitCost: 290,
              wholesalePrice: 450,
              openingStock: 8,
            },
            {
              color: "Moss Green",
              size: "40",
              unitCost: 295,
              wholesalePrice: 460,
              openingStock: 10,
            },
          ],
        },
      })
    );

    expect(saved.category).toBe("Indo Western");
    expect(saved.fabricType).toBe("Slub Khadi");
    expect(saved.sleeveType).toBe("THREE_QUARTER");
    expect(saved.fitType).toBe("RELAXED_FIT");

    const listed = await hydrateProducts({ styleCode: "DYN-501" });
    expect(listed).toHaveLength(1);
    expect(listed[0].variants.map((v) => v.size)).toEqual(["38", "40", "FREE"]);
  });
});
