import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { dbConnect, pingDatabase, withTransaction } from "@/lib/db";
import {
  AuditLog,
  Customer,
  CustomerLedgerEntry,
  Expense,
  FabricPurchase,
  InvoiceCounter,
  JobWorkOrder,
  PaymentReceipt,
  ProductStyle,
  ProductVariant,
  ProductionReceipt,
  RawMaterial,
  SalesInvoice,
  SalesReturn,
  ShopSettings,
  SizeSet,
  StockMovement,
  Supplier,
  SupplierLedgerEntry,
  User,
  getNextSequence,
  getShopSettings,
  hashPassword,
} from "@/models";

const ALL_20_MODELS = [
  User,
  ShopSettings,
  ProductStyle,
  ProductVariant,
  SizeSet,
  RawMaterial,
  Supplier,
  FabricPurchase,
  JobWorkOrder,
  ProductionReceipt,
  StockMovement,
  Customer,
  SalesInvoice,
  PaymentReceipt,
  CustomerLedgerEntry,
  SalesReturn,
  Expense,
  SupplierLedgerEntry,
  InvoiceCounter,
  AuditLog,
] as const;

async function createSeedActor() {
  const passwordHash = await hashPassword("VastraFlow@2026");
  return User.create({
    username: `actor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: "ERP Operator",
    passwordHash,
    role: "ADMIN",
    isActive: true,
  });
}

describe("VastraFlow ERP — All 20 Database Models, Validation, Indexes & Connectivity", () => {
  it("registers all 20 Mongoose models, pings MongoDB, and syncs all indexes cleanly", async () => {
    const conn = await dbConnect();
    expect(conn.connection.readyState).toBe(1);

    const ping = await pingDatabase();
    expect(ping.configured).toBe(true);
    expect(ping.connected).toBe(true);

    expect(ALL_20_MODELS).toHaveLength(20);
    const registered = mongoose.modelNames();
    for (const Model of ALL_20_MODELS) {
      expect(registered).toContain(Model.modelName);
      await expect(Model.syncIndexes()).resolves.toBeDefined();
    }
  });

  it("enforces unique indexes and supports soft-deleted SizeSet replacement", async () => {
    await dbConnect();
    const actor = await createSeedActor();
    await User.syncIndexes();
    await ProductStyle.syncIndexes();
    await ProductVariant.syncIndexes();
    await SizeSet.syncIndexes();

    // Multiple users with empty/undefined email allowed (sparse index)
    await User.create({
      username: "user_one",
      name: "User One",
      email: "",
      passwordHash: await hashPassword("Secret@1234"),
      role: "BILLING",
    });
    await User.create({
      username: "user_two",
      name: "User Two",
      email: "   ",
      passwordHash: await hashPassword("Secret@1234"),
      role: "MANAGER",
    });

    // Duplicate username rejected
    await expect(
      User.create({
        username: "user_one",
        name: "Dup User",
        passwordHash: await hashPassword("Secret@1234"),
        role: "BILLING",
      })
    ).rejects.toThrow(/E11000|duplicate/i);

    const style = await ProductStyle.create({
      name: "Imperial Poplin Solid",
      styleCode: "IMP-201",
      fabricType: "60x60 Poplin",
      createdBy: actor._id,
    });

    // Duplicate styleCode rejected
    await expect(
      ProductStyle.create({
        name: "Another Name",
        styleCode: "IMP-201",
        fabricType: "Cotton",
      })
    ).rejects.toThrow(/E11000|duplicate/i);

    const vS = await ProductVariant.create({
      productStyleId: style._id,
      color: "Navy Blue",
      size: "S",
      sku: "IMP-201-NAVY-S",
      costPricePaise: 26000,
      wholesaleRatePaise: 42000,
      currentStock: 20,
      minStockLevel: 5,
    });

    // Duplicate SKU rejected
    await expect(
      ProductVariant.create({
        productStyleId: style._id,
        color: "Sky Blue",
        size: "M",
        sku: "IMP-201-NAVY-S",
        costPricePaise: 26000,
        wholesaleRatePaise: 42000,
      })
    ).rejects.toThrow(/E11000|duplicate/i);

    // Duplicate active (productStyleId, color, setName) SizeSet rejected
    const activeSet = await SizeSet.create({
      setName: "5-Pc Combo",
      setCode: "COMBO-5",
      productStyleId: style._id,
      color: "Navy Blue",
      items: [{ productVariantId: vS._id, size: "S", qty: 2 }],
    });
    expect(activeSet.totalShirtsPerSet).toBe(2);

    await expect(
      SizeSet.create({
        setName: "5-Pc Combo",
        setCode: "COMBO-5B",
        productStyleId: style._id,
        color: "Navy Blue",
        items: [{ productVariantId: vS._id, size: "S", qty: 1 }],
      })
    ).rejects.toThrow(/E11000|duplicate/i);

    // After soft delete, recreating same set name succeeds under partial index
    activeSet.isDeleted = true;
    activeSet.deletedAt = new Date();
    await activeSet.save();

    const recreated = await SizeSet.create({
      setName: "5-Pc Combo",
      setCode: "COMBO-5",
      productStyleId: style._id,
      color: "Navy Blue",
      items: [{ productVariantId: vS._id, size: "S", qty: 3 }],
    });
    expect(recreated.totalShirtsPerSet).toBe(3);
  });

  it("rejects non-integer paise money floats, negative stock, and domain rule violations", async () => {
    await dbConnect();
    const actor = await createSeedActor();
    const style = await ProductStyle.create({
      name: "Twill Check",
      styleCode: "TWL-301",
      fabricType: "Cotton Twill",
    });

    // Reject float money on ProductVariant
    await expect(
      ProductVariant.create({
        productStyleId: style._id,
        color: "Maroon",
        size: "M",
        sku: "TWL-301-MRN-M",
        costPricePaise: 250.5,
        wholesaleRatePaise: 41000,
      })
    ).rejects.toThrow(/integer/i);

    // Reject negative stock on ProductVariant
    await expect(
      ProductVariant.create({
        productStyleId: style._id,
        color: "Maroon",
        size: "M",
        sku: "TWL-301-MRN-M",
        costPricePaise: 25000,
        wholesaleRatePaise: 41000,
        currentStock: -1,
      })
    ).rejects.toThrow(/negative/i);

    // Reject fractional piece delta in FINISHED_GOOD StockMovement
    const validVariant = await ProductVariant.create({
      productStyleId: style._id,
      color: "Maroon",
      size: "L",
      sku: "TWL-301-MRN-L",
      costPricePaise: 25000,
      wholesaleRatePaise: 42000,
      currentStock: 10,
    });

    await expect(
      StockMovement.create({
        itemType: "FINISHED_GOOD",
        productStyleId: style._id,
        productVariantId: validVariant._id,
        color: "Maroon",
        size: "L",
        skuLabel: validVariant.sku,
        movementType: "ADJUSTMENT_IN",
        quantityDelta: 1.5,
        balanceAfter: 11,
        unit: "PIECE",
        unitCostPaise: 25000,
        totalValuePaise: 25000,
        referenceType: "STOCK_ADJUSTMENT",
        createdBy: actor._id,
        createdByName: actor.name,
      })
    ).rejects.toThrow(/integer piece count/i);

    // Reject duplicate sizes inside a SizeSet
    await expect(
      SizeSet.create({
        setName: "Invalid Dup Size Set",
        productStyleId: style._id,
        color: "Maroon",
        items: [
          { productVariantId: validVariant._id, size: "L", qty: 1 },
          { productVariantId: validVariant._id, size: "L", qty: 2 },
        ],
      })
    ).rejects.toThrow(/Duplicate size/i);

    // Reject empty SalesInvoice without lines
    const customer = await Customer.create({
      customerCode: "CUST-001",
      shopName: "Mahalaxmi Menswear",
      phone: "9822001122",
    });

    await expect(
      SalesInvoice.create({
        invoiceNumber: "VFL-2026-0001",
        customerId: customer._id,
        customerName: customer.shopName,
        invoiceDate: new Date(),
        sizeSetLines: [],
        looseLines: [],
        totalPieces: 5,
        subtotalTaxablePaise: 200000,
        cgstPaise: 5000,
        sgstPaise: 5000,
        igstPaise: 0,
        totalGstPaise: 10000,
        grandTotalPaise: 210000,
        createdBy: actor._id,
        createdByName: actor.name,
      })
    ).rejects.toThrow(/at least one sizeSetLine or looseLine/i);

    // Reject over-allocated PaymentReceipt
    const fakeInvoiceId = new mongoose.Types.ObjectId();
    await expect(
      PaymentReceipt.create({
        receiptNumber: "RCP-2026-0001",
        customerId: customer._id,
        customerName: customer.shopName,
        receiptDate: new Date(),
        amountPaise: 100000,
        paymentMode: "UPI",
        allocations: [
          {
            salesInvoiceId: fakeInvoiceId,
            invoiceNumber: "VFL-2026-0001",
            allocatedPaise: 120000,
          },
        ],
        createdBy: actor._id,
        createdByName: actor.name,
      })
    ).rejects.toThrow(/cannot exceed PaymentReceipt amountPaise/i);

    // Reject CustomerLedgerEntry & SupplierLedgerEntry with both debit & credit > 0
    await expect(
      CustomerLedgerEntry.create({
        customerId: customer._id,
        entryDate: new Date(),
        entryType: "SALES_INVOICE",
        debitPaise: 10000,
        creditPaise: 5000,
        runningBalancePaise: 5000,
        referenceType: "SALES_INVOICE",
        referenceId: fakeInvoiceId,
        referenceNumber: "VFL-2026-0001",
        description: "Invalid entry",
        createdBy: actor._id,
      })
    ).rejects.toThrow(/cannot have both debitPaise and creditPaise/i);

    const jobber = await Supplier.create({
      name: "Shree Stitching Unit",
      partyType: "JOB_WORKER",
      defaultStitchingRatePaise: 6500,
    });

    await expect(
      SupplierLedgerEntry.create({
        supplierId: jobber._id,
        entryDate: new Date(),
        entryType: "JOB_WORK_CHARGE",
        creditPaise: 10000,
        debitPaise: 1000,
        runningBalancePaise: 9000,
        referenceType: "PRODUCTION_RECEIPT",
        referenceId: fakeInvoiceId,
        referenceNumber: "PRD-2026-0001",
        description: "Invalid supplier entry",
        createdBy: actor._id,
      })
    ).rejects.toThrow(/cannot have both creditPaise and debitPaise/i);

    // Expense auto-calculates totalAmountPaise and rejects float paise
    const exp = await Expense.create({
      expenseNumber: "EXP-2026-0001",
      category: "TRANSPORT_FREIGHT",
      title: "Surat Fabric Transport",
      expenseDate: new Date(),
      amountPaise: 120000,
      gstAmountPaise: 6000,
      paymentMode: "UPI",
      createdBy: actor._id,
      createdByName: actor.name,
    });
    expect(exp.totalAmountPaise).toBe(126000);

    await expect(
      Expense.create({
        expenseNumber: "EXP-2026-0002",
        category: "RENT",
        title: "Invalid float expense",
        expenseDate: new Date(),
        amountPaise: 5000.25,
        paymentMode: "CASH",
        createdBy: actor._id,
        createdByName: actor.name,
      })
    ).rejects.toThrow(/integer/i);
  });

  it("supports complete shirt production and wholesale billing relational graph inside transactions", async () => {
    await dbConnect();
    const actor = await createSeedActor();
    const settings = await getShopSettings();

    const result = await withTransaction(async (session) => {
      const [fabric] = await RawMaterial.create(
        [
          {
            code: "FAB-GIZA-WHT",
            name: "Giza Cotton White 58in",
            materialType: "FABRIC",
            unit: "METER",
            currentStock: 500,
            avgCostPerUnitPaise: 18000,
            lastPurchaseRatePaise: 18000,
          },
        ],
        { session }
      );

      const [jobWorker] = await Supplier.create(
        [
          {
            name: "Solapur Garment Works",
            partyType: "JOB_WORKER",
            defaultStitchingRatePaise: 7000, // ₹70/shirt
            stateCode: settings.stateCode,
          },
        ],
        { session }
      );

      const [style] = await ProductStyle.create(
        [
          {
            name: "Giza Classic Formal White",
            styleCode: "GZ-501",
            fabricType: "Giza Cotton",
            gstRate: 5,
            createdBy: actor._id,
          },
        ],
        { session }
      );

      const sizes = ["S", "M", "L", "XL", "XXL"];
      const variants = await ProductVariant.create(
        sizes.map((size) => ({
          productStyleId: style._id,
          color: "White",
          size,
          sku: `GZ-501-WHITE-${size}`,
          costPricePaise: 29500,
          wholesaleRatePaise: 46000,
          mrpPaise: 99900,
          currentStock: 0,
        })),
        { session, ordered: true }
      );

      const [sizeSet] = await SizeSet.create(
        [
          {
            setName: "Standard 5-Pc White",
            setCode: "GZ5",
            productStyleId: style._id,
            color: "White",
            items: variants.map((v) => ({
              productVariantId: v._id,
              size: v.size,
              qty: 1,
            })),
          },
        ],
        { session }
      );

      // Issue JobWorkOrder for 100 shirts (20 sets) using 160m fabric
      const challanNo = await getNextSequence("JOB_WORK", "JOB", session);
      const [jobOrder] = await JobWorkOrder.create(
        [
          {
            challanNumber: challanNo,
            jobWorkerId: jobWorker._id,
            jobWorkerName: jobWorker.name,
            productStyleId: style._id,
            styleCode: style.styleCode,
            productName: style.name,
            issueDate: new Date(),
            rawMaterialsIssued: [
              {
                rawMaterialId: fabric._id,
                materialCode: fabric.code,
                materialName: fabric.name,
                unit: fabric.unit,
                quantityIssued: 160,
                costPerUnitPaise: 18000,
                totalCostPaise: 2880000,
              },
            ],
            targetVariants: variants.map((v) => ({
              productVariantId: v._id,
              sku: v.sku,
              color: v.color,
              size: v.size,
              plannedQty: 20,
              receivedQty: 20,
              rejectedQty: 0,
            })),
            agreedStitchingRatePerPiecePaise: 7000,
            status: "COMPLETED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // Deduct fabric atomically & record ProductionReceipt
      fabric.currentStock -= 160;
      await fabric.save({ session });

      const receiptNo = await getNextSequence(
        "PRODUCTION_RECEIPT",
        "PRD",
        session
      );
      const [prodReceipt] = await ProductionReceipt.create(
        [
          {
            receiptNumber: receiptNo,
            jobWorkOrderId: jobOrder._id,
            challanNumber: challanNo,
            jobWorkerId: jobWorker._id,
            jobWorkerName: jobWorker.name,
            productStyleId: style._id,
            receiptDate: new Date(),
            items: variants.map((v) => ({
              productVariantId: v._id,
              sku: v.sku,
              color: v.color,
              size: v.size,
              acceptedQty: 20,
              rejectedQty: 0,
              fabricCostPerPiecePaise: 28800,
              stitchingRatePerPiecePaise: 7000,
              unitCostPaise: 35800,
            })),
            stitchingChargePaise: 700000,
            totalPayablePaise: 700000,
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      for (const v of variants) {
        v.currentStock += 20;
        await v.save({ session });
      }

      // Wholesale Sale: sell 4 SizeSets (20 shirts total, 4 per size)
      const [customer] = await Customer.create(
        [
          {
            customerCode: "RET-101",
            shopName: "Royal Apparel Mart",
            phone: "9890012345",
            city: "Pune",
            creditLimitPaise: 5000000,
          },
        ],
        { session }
      );

      const invNo = await getNextSequence("SALES_INVOICE", "VFL", session);
      // 4 sets * 5 pcs * ₹460 = ₹9,200 taxable (920000 paise); 5% GST = 46000 paise -> 966000 paise
      const [invoice] = await SalesInvoice.create(
        [
          {
            invoiceNumber: invNo,
            customerId: customer._id,
            customerName: customer.shopName,
            invoiceDate: new Date(),
            isInterState: false,
            sizeSetLines: [
              {
                sizeSetId: sizeSet._id,
                productStyleId: style._id,
                styleCode: style.styleCode,
                productName: style.name,
                color: "White",
                setName: sizeSet.setName,
                setCount: 4,
                piecesPerSet: 5,
                totalPieces: 20,
                setRatePaise: 230000,
                gstRate: 5,
                taxableAmountPaise: 920000,
                cgstPaise: 23000,
                sgstPaise: 23000,
                igstPaise: 0,
                lineTotalPaise: 966000,
                variantBreakdown: variants.map((v) => ({
                  productVariantId: v._id,
                  sku: v.sku,
                  size: v.size,
                  qtyPerSet: 1,
                  totalQty: 4,
                  ratePerPiecePaise: 46000,
                  costPerPiecePaise: 35800,
                })),
              },
            ],
            looseLines: [],
            totalPieces: 20,
            subtotalTaxablePaise: 920000,
            cgstPaise: 23000,
            sgstPaise: 23000,
            igstPaise: 0,
            totalGstPaise: 46000,
            roundOffPaise: 0,
            grandTotalPaise: 966000,
            totalCogsPaise: 716000,
            paidAmountPaise: 400000,
            balanceDuePaise: 566000,
            paymentMode: "CREDIT",
            paymentStatus: "PARTIAL",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // Receipt ₹4,000 + SalesReturn 1 shirt size L
      const payNo = await getNextSequence("PAYMENT_RECEIPT", "RCP", session);
      const [payReceipt] = await PaymentReceipt.create(
        [
          {
            receiptNumber: payNo,
            customerId: customer._id,
            customerName: customer.shopName,
            receiptDate: new Date(),
            amountPaise: 400000,
            paymentMode: "UPI",
            referenceNo: "UPI-REF-778899",
            allocations: [
              {
                salesInvoiceId: invoice._id,
                invoiceNumber: invoice.invoiceNumber,
                allocatedPaise: 400000,
              },
            ],
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      const retNo = await getNextSequence("SALES_RETURN", "SRN", session);
      const variantL = variants.find((v) => v.size === "L")!;
      // Return 1 shirt ₹460 + 5% GST = ₹483 = 48300 paise
      const [salesReturn] = await SalesReturn.create(
        [
          {
            returnNumber: retNo,
            customerId: customer._id,
            customerName: customer.shopName,
            salesInvoiceId: invoice._id,
            originalInvoiceNumber: invoice.invoiceNumber,
            returnDate: new Date(),
            items: [
              {
                productVariantId: variantL._id,
                sku: variantL.sku,
                productName: style.name,
                color: "White",
                size: "L",
                returnedQty: 1,
                ratePerPiecePaise: 46000,
                costPerPiecePaise: 35800,
                gstRate: 5,
                taxableAmountPaise: 46000,
                cgstPaise: 1150,
                sgstPaise: 1150,
                igstPaise: 0,
                lineTotalPaise: 48300,
                restockable: true,
              },
            ],
            subtotalTaxablePaise: 46000,
            totalGstPaise: 2300,
            roundOffPaise: 0,
            totalReturnPaise: 48300,
            refundMode: "ADJUST_BALANCE",
            reason: "Size exchange adjustment",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // Update variant stocks after sale (-4 each) and return (+1 on L)
      for (const v of variants) {
        v.currentStock -= 4;
        if (v._id.equals(variantL._id)) {
          v.currentStock += 1;
        }
        await v.save({ session });
      }

      // Customer ledger reconciliation: 966000 invoiced - 400000 paid - 48300 returned = 517700 paise
      await CustomerLedgerEntry.create(
        [
          {
            customerId: customer._id,
            entryDate: new Date(),
            entryType: "SALES_INVOICE",
            debitPaise: 966000,
            creditPaise: 0,
            runningBalancePaise: 966000,
            referenceType: "SALES_INVOICE",
            referenceId: invoice._id,
            referenceNumber: invoice.invoiceNumber,
            description: `Wholesale invoice ${invoice.invoiceNumber}`,
            createdBy: actor._id,
          },
          {
            customerId: customer._id,
            entryDate: new Date(),
            entryType: "PAYMENT_RECEIPT",
            debitPaise: 0,
            creditPaise: 400000,
            runningBalancePaise: 566000,
            paymentMode: "UPI",
            referenceType: "PAYMENT_RECEIPT",
            referenceId: payReceipt._id,
            referenceNumber: payReceipt.receiptNumber,
            description: `UPI payment ${payReceipt.receiptNumber}`,
            createdBy: actor._id,
          },
          {
            customerId: customer._id,
            entryDate: new Date(),
            entryType: "SALES_RETURN",
            debitPaise: 0,
            creditPaise: 48300,
            runningBalancePaise: 517700,
            referenceType: "SALES_RETURN",
            referenceId: salesReturn._id,
            referenceNumber: salesReturn.returnNumber,
            description: `Sales return ${salesReturn.returnNumber}`,
            createdBy: actor._id,
          },
        ],
        { session, ordered: true }
      );

      customer.totalInvoicedPaise = 966000;
      customer.totalPaidPaise = 400000;
      customer.totalReturnedPaise = 48300;
      customer.outstandingBalancePaise = 517700;
      await customer.save({ session });

      return {
        jobOrder,
        prodReceipt,
        invoice,
        payReceipt,
        salesReturn,
        customer,
        variantL,
      };
    });

    expect(result.jobOrder.totalPlannedPieces).toBe(100);
    expect(result.jobOrder.estimatedFabricCostPaise).toBe(2880000);
    expect(result.prodReceipt.totalAcceptedPieces).toBe(100);
    expect(result.payReceipt.unallocatedPaise).toBe(0);
    expect(result.salesReturn.totalReturnedPieces).toBe(1);
    expect(result.customer.outstandingBalancePaise).toBe(517700);
    expect(result.variantL.currentStock).toBe(17); // 20 received - 4 sold + 1 returned
  });
});
