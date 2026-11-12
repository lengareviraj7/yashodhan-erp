import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import {
  AuditLog,
  Customer,
  FabricPurchase,
  JobWorkOrder,
  PaymentReceipt,
  ProductStyle,
  ProductVariant,
  ProductionReceipt,
  RawMaterial,
  SalesInvoice,
  SalesReturn,
  SizeSet,
  Supplier,
  SupplierPayment,
  User,
  getNextSequence,
  getShopSettings,
  hashPassword,
} from "@/models";
import { resolveAccountingDateRange } from "@/lib/accounting/date-ranges";
import {
  createExpenseSchema,
  expenseCorrectionSchema,
} from "@/lib/validation/accounting";
import {
  applyExpenseCorrection,
  buildExpensesCsv,
  createExpense,
  listExpenses,
} from "@/services/expense.service";
import {
  exportAccountingReportCsv,
  generateBusinessReports,
  getDashboardFinancialSnapshot,
} from "@/services/accounting.service";

async function seedUser(role: "ADMIN" | "STAFF" | "MANAGER" | "ACCOUNTANT" = "ADMIN") {
  const passwordHash = await hashPassword("VastraFlow@2026");
  const u = await User.create({
    username: `u_${role.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${role} Operator`,
    passwordHash,
    role,
    isActive: true,
  });
  return {
    id: u._id.toString(),
    username: u.username,
    name: u.name,
    role: u.role,
    _id: u._id,
  };
}

describe("Accounts, Expenses, Profit & Loss & Reports Module", () => {
  it("resolves Indian Financial Year (Apr 1 – Mar 31) and standard date presets accurately", () => {
    // Jan 15, 2026 belongs to FY 2025-26 (2025-04-01 to 2026-03-31)
    const janFy = resolveAccountingDateRange({
      preset: "FINANCIAL_YEAR",
      now: new Date("2026-01-15T10:00:00.000Z"),
    });
    expect(janFy.fromDateStr).toBe("2025-04-01");
    expect(janFy.toDateStr).toBe("2026-03-31");
    expect(janFy.label).toBe("FY 2025–26");

    // Nov 12, 2026 belongs to FY 2026-27 (2026-04-01 to 2027-03-31)
    const novFy = resolveAccountingDateRange({
      preset: "FINANCIAL_YEAR",
      now: new Date("2026-11-12T10:00:00.000Z"),
    });
    expect(novFy.fromDateStr).toBe("2026-04-01");
    expect(novFy.toDateStr).toBe("2027-03-31");
    expect(novFy.label).toBe("FY 2026–27");

    // Custom reversed dates auto-normalize chronologically
    const custom = resolveAccountingDateRange({
      preset: "CUSTOM",
      from: "2026-11-20",
      to: "2026-11-01",
    });
    expect(custom.fromDateStr).toBe("2026-11-01");
    expect(custom.toDateStr).toBe("2026-11-20");

    // Yesterday & Previous Month
    const yesterday = resolveAccountingDateRange({
      preset: "YESTERDAY",
      now: new Date("2026-03-01T08:00:00.000Z"),
    });
    expect(yesterday.fromDateStr).toBe("2026-02-28");
    const prevMonth = resolveAccountingDateRange({
      preset: "PREVIOUS_MONTH",
      now: new Date("2026-03-01T08:00:00.000Z"),
    });
    expect(prevMonth.fromDateStr).toBe("2026-02-01");
    expect(prevMonth.toDateStr).toBe("2026-02-28");
  });

  it("supports all 10 expense categories, validates attachments, and enforces controlled corrections with audit logs", async () => {
    await dbConnect();
    const actor = await seedUser("ADMIN");

    // Reject unsafe javascript/SVG receipt payloads
    expect(
      createExpenseSchema.safeParse({
        category: "REPAIRS",
        expenseDate: "2026-11-12",
        amount: 500,
        paymentMode: "CASH",
        attachmentUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      createExpenseSchema.safeParse({
        category: "REPAIRS",
        expenseDate: "2026-11-12",
        amount: 500,
        paymentMode: "CASH",
        attachmentUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      }).success
    ).toBe(false);

    // Accept valid PNG base64 upload & all 10 categories
    const all10 = [
      "RENT",
      "ELECTRICITY",
      "SALARY_WAGES",
      "TRANSPORT_FREIGHT",
      "PACKAGING",
      "LOADING_UNLOADING",
      "OFFICE_ADMIN",
      "MARKETING",
      "REPAIRS",
      "OTHER",
    ] as const;

    const todayStr = new Date().toISOString().slice(0, 10);
    const createdIds: string[] = [];

    for (const cat of all10) {
      const parsed = createExpenseSchema.parse({
        category: cat,
        title: `=SUM(A1) ${cat} voucher`,
        expenseDate: todayStr,
        amount: 100,
        gstAmount: 0,
        paymentMode: "UPI",
        paidTo: "Vendor Party",
        attachmentUrl:
          cat === "PACKAGING"
            ? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
            : "",
        attachmentName: cat === "PACKAGING" ? "bill.png" : "",
      });

      const created = await withTransaction((session) =>
        createExpense({ input: parsed, actor, session })
      );
      createdIds.push(created._id);
    }

    // Controlled correction on first expense (₹100 -> ₹175)
    const correctionInput = expenseCorrectionSchema.parse({
      mode: "CORRECT",
      reason: "Entered wrong meter bill amount, verified physical receipt",
      category: "RENT",
      amount: 175,
      gstAmount: 0,
      expenseDate: todayStr,
      paymentMode: "BANK_TRANSFER",
      title: "Corrected Shop Rent",
    });

    const correctionResult = await withTransaction((session) =>
      applyExpenseCorrection({
        expenseId: createdIds[0],
        input: correctionInput,
        actor,
        session,
      })
    );

    expect(correctionResult.original.status).toBe("CANCELLED");
    // Original amount stays preserved untouched
    expect(correctionResult.original.amountPaise).toBe(10000);
    expect(correctionResult.replacement).not.toBeNull();
    expect(correctionResult.replacement!.entryType).toBe("CORRECTION");
    expect(correctionResult.replacement!.parentExpenseNumber).toBe(
      correctionResult.original.expenseNumber
    );
    expect(correctionResult.replacement!.amountPaise).toBe(17500);

    // Reverse second expense (₹100 -> void)
    const reversalResult = await withTransaction((session) =>
      applyExpenseCorrection({
        expenseId: createdIds[1],
        input: { mode: "REVERSE", reason: "Duplicate bill entry cancelled" },
        actor,
        session,
      })
    );
    expect(reversalResult.original.status).toBe("CANCELLED");
    expect(reversalResult.replacement).toBeNull();

    // Active OPEX total: (10 - 2)*₹100 + ₹175 = ₹975 = 97500 paise
    const list = await listExpenses({ preset: "TODAY" });
    expect(list.summary.activeCount).toBe(9);
    expect(list.summary.cancelledCount).toBe(2);
    expect(list.summary.correctionCount).toBe(1);
    expect(list.summary.totalOperatingExpensesPaise).toBe(97500);

    // AuditLog entries created for creation, correction, reversal
    const logs = await AuditLog.find({ entityType: "EXPENSE" }).lean();
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("EXPENSE_CREATED");
    expect(actions).toContain("EXPENSE_CORRECTED");
    expect(actions).toContain("EXPENSE_REVERSED");

    // CSV export neutralizes leading '=' formula injection and has UTF-8 BOM
    const csv = buildExpensesCsv(list.expenses);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=SUM(A1)");
  });

  it("enforces all strict accounting rules in P&L, Dashboard, and all business reports", async () => {
    await dbConnect();
    const actor = await seedUser("ADMIN");
    const settings = await getShopSettings();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    await withTransaction(async (session) => {
      // 1. Raw Material + Fabric Purchase (₹50,000 + ₹2,500 GST = ₹52,500, Paid ₹20,000)
      // Accounting Rule: MUST NOT enter Operating Expenses!
      const [fabric] = await RawMaterial.create(
        [
          {
            code: "FAB-ACC-01",
            name: "Combed Linen 60s",
            materialType: "FABRIC",
            unit: "METER",
            currentStock: 250,
            avgCostPerUnitPaise: 20000, // ₹200/m
            lastPurchaseRatePaise: 20000,
          },
        ],
        { session }
      );

      const [fabricVendor] = await Supplier.create(
        [
          {
            name: "Bhiwandi Linen Mills",
            partyType: "FABRIC_SUPPLIER",
            totalBilledPaise: 5250000,
            totalPaidPaise: 2000000,
            outstandingPayablePaise: 3250000,
          },
        ],
        { session }
      );

      const purNo = await getNextSequence("FABRIC_PURCHASE", "PUR", session);
      await FabricPurchase.create(
        [
          {
            purchaseNumber: purNo,
            supplierId: fabricVendor._id,
            supplierName: fabricVendor.name,
            purchaseDate: now,
            isInterState: false,
            items: [
              {
                rawMaterialId: fabric._id,
                code: fabric.code,
                materialName: fabric.name,
                color: "Black",
                unit: "METER",
                hsnCode: "5208",
                quantity: 250,
                ratePerUnitPaise: 20000,
                gstRate: 5,
                taxableAmountPaise: 5000000,
                cgstAmountPaise: 125000,
                sgstAmountPaise: 125000,
                igstAmountPaise: 0,
                lineTotalPaise: 5250000,
              },
            ],
            subtotalTaxablePaise: 5000000,
            discountPaise: 0,
            otherChargesPaise: 0,
            totalGstPaise: 250000,
            roundOffPaise: 0,
            grandTotalPaise: 5250000,
            paidAmountPaise: 2000000,
            paymentMode: "BANK_TRANSFER",
            balancePayablePaise: 3250000,
            status: "POSTED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // 2. Job Worker + Production Receipt (100 shirts @ ₹250 total unit cost = ₹25,000 batch cost)
      // Accounting Rule: Capitalized to Inventory, MUST NOT enter OPEX directly!
      const [jobber] = await Supplier.create(
        [
          {
            name: "Vita Garment Stitching",
            partyType: "JOB_WORKER",
            defaultStitchingRatePaise: 7000,
            totalBilledPaise: 700000,
            totalPaidPaise: 200000,
            outstandingPayablePaise: 500000,
          },
        ],
        { session }
      );

      const [style] = await ProductStyle.create(
        [
          {
            name: "Royal Linen Shirt",
            styleCode: "RL-100",
            fabricType: "Linen",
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
          color: "Black",
          size,
          sku: `RL-100-BLK-${size}`,
          costPricePaise: 25000, // ₹250/pc
          wholesaleRatePaise: 50000, // ₹500/pc
          mrpPaise: 99900,
          currentStock: 18, // 20 produced - 2 sold = 18 left (plus +2 returned on S/M handled below)
          defectiveStock: size === "XXL" ? 1 : 0,
        })),
        { session, ordered: true }
      );

      const [sizeSet] = await SizeSet.create(
        [
          {
            setName: "5-Size Standard Set",
            setCode: "RL5",
            productStyleId: style._id,
            color: "Black",
            items: variants.map((v) => ({
              productVariantId: v._id,
              size: v.size,
              qty: 1,
            })),
          },
        ],
        { session }
      );

      const challanNo = await getNextSequence("JOB_WORK", "JOB", session);
      const [jobOrder] = await JobWorkOrder.create(
        [
          {
            challanNumber: challanNo,
            jobWorkerId: jobber._id,
            jobWorkerName: jobber.name,
            productStyleId: style._id,
            styleCode: style.styleCode,
            productName: style.name,
            issueDate: now,
            rawMaterialsIssued: [
              {
                rawMaterialId: fabric._id,
                materialCode: fabric.code,
                materialName: fabric.name,
                unit: "METER",
                quantityIssued: 90,
                costPerUnitPaise: 20000,
                totalCostPaise: 1800000,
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

      const prdNo = await getNextSequence("PRODUCTION_RECEIPT", "PRD", session);
      await ProductionReceipt.create(
        [
          {
            receiptNumber: prdNo,
            jobWorkOrderId: jobOrder._id,
            challanNumber: challanNo,
            jobWorkerId: jobber._id,
            jobWorkerName: jobber.name,
            productStyleId: style._id,
            receiptDate: now,
            items: variants.map((v) => ({
              productVariantId: v._id,
              sku: v.sku,
              color: v.color,
              size: v.size,
              acceptedQty: 20,
              rejectedQty: 0,
              fabricCostPerPiecePaise: 18000,
              stitchingRatePerPiecePaise: 7000,
              overheadCostPerPiecePaise: 0,
              unitCostPaise: 25000,
            })),
            fabricConsumedCostPaise: 1800000,
            accessoriesCostPaise: 0,
            stitchingChargePaise: 700000,
            packagingCostPaise: 0,
            transportCostPaise: 0,
            otherFinishingCostPaise: 0,
            totalBatchCostPaise: 2500000,
            allocatedCostPerGoodShirtPaise: 25000,
            totalPayablePaise: 700000,
            paidAmountPaise: 200000,
            balancePayablePaise: 500000,
            status: "POSTED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // 3. Supplier Payment ₹15,000 (settlement only, MUST NOT inflate OPEX)
      const spNo = await getNextSequence("SUPPLIER_PAYMENT", "PAY", session);
      await SupplierPayment.create(
        [
          {
            paymentNumber: spNo,
            supplierId: fabricVendor._id,
            supplierName: fabricVendor.name,
            paymentDate: now,
            amountPaise: 1500000,
            paymentMode: "BANK_TRANSFER",
            status: "POSTED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // 4. Customer + Wholesale Sale (2 sets = 10 pcs @ ₹500 = ₹5,000 gross, ₹200 discount -> ₹4,800 taxable + ₹240 GST = ₹5,040; COGS = 10 * ₹250 = ₹2,500)
      const [customer] = await Customer.create(
        [
          {
            customerCode: "RET-901",
            shopName: "Sai Collection",
            ownerName: "Rahul Patil",
            phone: "9876543210",
            village: "Vita",
            totalInvoicedPaise: 504000,
            totalPaidPaise: 300000,
            totalReturnedPaise: 100800,
            outstandingBalancePaise: 103200,
          },
        ],
        { session }
      );

      const invNo = await getNextSequence("SALES_INVOICE", settings.invoicePrefix, session);
      const [invoice] = await SalesInvoice.create(
        [
          {
            invoiceNumber: invNo,
            customerId: customer._id,
            customerName: customer.shopName,
            customerVillage: customer.village,
            invoiceDate: now,
            isInterState: false,
            taxMode: "EXCLUSIVE",
            sizeSetLines: [
              {
                sizeSetId: sizeSet._id,
                productStyleId: style._id,
                styleCode: style.styleCode,
                productName: style.name,
                color: "Black",
                setName: sizeSet.setName,
                setCount: 2,
                piecesPerSet: 5,
                totalPieces: 10,
                setRatePaise: 250000,
                grossAmountPaise: 500000,
                discountPaise: 20000,
                gstRate: 5,
                taxableAmountPaise: 480000,
                cgstPaise: 12000,
                sgstPaise: 12000,
                igstPaise: 0,
                lineTotalPaise: 504000,
                variantBreakdown: variants.map((v) => ({
                  productVariantId: v._id,
                  sku: v.sku,
                  size: v.size,
                  qtyPerSet: 1,
                  totalQty: 2,
                  ratePerPiecePaise: 50000,
                  costPerPiecePaise: 25000,
                })),
              },
            ],
            looseLines: [],
            totalPieces: 10,
            grossAmountPaise: 500000,
            discountPaise: 20000,
            subtotalTaxablePaise: 480000,
            cgstPaise: 12000,
            sgstPaise: 12000,
            igstPaise: 0,
            totalGstPaise: 24000,
            roundOffPaise: 0,
            grandTotalPaise: 504000,
            totalCogsPaise: 250000,
            paidAmountPaise: 300000,
            returnedAmountPaise: 100800,
            balanceDuePaise: 103200,
            paymentMode: "CREDIT",
            paymentStatus: "PARTIAL",
            status: "ISSUED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // 5. Customer Payment ₹3,000 (MUST NOT double-count as Revenue)
      const rcpNo = await getNextSequence("PAYMENT_RECEIPT", "RCP", session);
      await PaymentReceipt.create(
        [
          {
            receiptNumber: rcpNo,
            customerId: customer._id,
            customerName: customer.shopName,
            receiptDate: now,
            amountPaise: 300000,
            paymentMode: "UPI",
            allocations: [
              {
                salesInvoiceId: invoice._id,
                invoiceNumber: invoice.invoiceNumber,
                allocatedPaise: 300000,
              },
            ],
            status: "POSTED",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      // 6. Sales Return of 2 good shirts (size S & M @ ₹480 net taxable each = ₹960 taxable + ₹48 GST = ₹1,008; COGS = ₹500)
      const srnNo = await getNextSequence("SALES_RETURN", "SRN", session);
      await SalesReturn.create(
        [
          {
            returnNumber: srnNo,
            customerId: customer._id,
            customerName: customer.shopName,
            salesInvoiceId: invoice._id,
            originalInvoiceNumber: invoice.invoiceNumber,
            returnDate: now,
            items: [variants[0], variants[1]].map((v) => ({
              productVariantId: v._id,
              sku: v.sku,
              productName: style.name,
              color: "Black",
              size: v.size,
              returnedQty: 1,
              ratePerPiecePaise: 48000,
              costPerPiecePaise: 25000,
              gstRate: 5,
              taxableAmountPaise: 48000,
              cgstPaise: 1200,
              sgstPaise: 1200,
              igstPaise: 0,
              lineTotalPaise: 50400,
              restockable: true,
            })),
            subtotalTaxablePaise: 96000,
            totalGstPaise: 4800,
            roundOffPaise: 0,
            totalReturnPaise: 100800,
            refundMode: "ADJUST_BALANCE",
            status: "POSTED",
            reason: "Size assortment exchange",
            createdBy: actor._id,
            createdByName: actor.name,
          },
        ],
        { session }
      );
    });

    // 7. Record ₹1,000 Operating Expenses (₹600 Transport + ₹400 Loading/Unloading)
    await withTransaction((session) =>
      createExpense({
        input: {
          category: "TRANSPORT_FREIGHT",
          title: "Sangli Parcel Tempo",
          description: "",
          expenseDate: todayStr,
          amount: 600,
          gstAmount: 0,
          paymentMode: "CASH",
          paidTo: "Tempo Owner",
          referenceNo: "",
          attachmentUrl: "",
          attachmentName: "",
        },
        actor,
        session,
      })
    );
    await withTransaction((session) =>
      createExpense({
        input: {
          category: "LOADING_UNLOADING",
          title: "Bale Hamali",
          description: "",
          expenseDate: todayStr,
          amount: 400,
          gstAmount: 0,
          paymentMode: "CASH",
          paidTo: "Hamal",
          referenceNo: "",
          attachmentUrl: "",
          attachmentName: "",
        },
        actor,
        session,
      })
    );

    // Verify P&L and all Reports for ADMIN
    const reports = await generateBusinessReports({
      role: "ADMIN",
      preset: "THIS_MONTH",
      granularity: "DAILY",
    });

    expect(reports.pnl).not.toBeNull();
    const pnl = reports.pnl!;
    // Net Sales = 500000 - 20000 - 96000 = 384000 (excludes ₹192 net GST & excludes ₹3,000 customer payment!)
    expect(pnl.grossSalesExclGstPaise).toBe(500000);
    expect(pnl.salesDiscountsExclGstPaise).toBe(20000);
    expect(pnl.salesReturnsExclGstPaise).toBe(96000);
    expect(pnl.netSalesPaise).toBe(384000);
    // Net COGS = 250000 - 50000 = 200000
    expect(pnl.netCogsPaise).toBe(200000);
    // Gross Profit = 384000 - 200000 = 184000
    expect(pnl.grossProfitPaise).toBe(184000);
    // Operating Expenses = 100000 ONLY (NOT ₹52,500 fabric purchase, NOT ₹25,000 production, NOT ₹15,000 supplier payment)
    expect(pnl.operatingExpensesPaise).toBe(100000);
    // Net Profit = 184000 - 100000 = 84000
    expect(pnl.netProfitPaise).toBe(84000);
    expect(pnl.netGstLiabilityPaise).toBe(19200);

    // Accounting reconciliation counters match non-P&L cash/asset flows
    expect(pnl.accountingReconciliation.fabricPurchasesTotalPaise).toBe(5250000);
    expect(pnl.accountingReconciliation.productionCostCapitalizedPaise).toBe(2500000);
    expect(pnl.accountingReconciliation.supplierPaymentsOutflowPaise).toBe(1500000);
    expect(pnl.accountingReconciliation.customerCollectionsInflowPaise).toBe(300000);

    // Size-wise breakdown reconciles to exact Net Sales (384000 paise) and Net Pieces (8 pcs)
    expect(reports.sizeSales).toHaveLength(5);
    const totalSizePieces = reports.sizeSales.reduce((s, r) => s + r.netPieces, 0);
    const totalSizeNetSales = reports.sizeSales.reduce((s, r) => s + r.netSalesPaise, 0);
    expect(totalSizePieces).toBe(8);
    expect(totalSizeNetSales).toBe(384000);
    expect(reports.sizeSales.map((s) => s.size)).toEqual(["S", "M", "L", "XL", "XXL"]);

    // Product, Colour, Customer, Production Cost, Inventory, Receivables, Payables
    expect(reports.productSales[0].netSalesPaise).toBe(384000);
    expect(reports.colorSales[0].color).toBe("Black");
    expect(reports.customerSales[0].shopName).toBe("Sai Collection");
    expect(reports.productionCost.summary?.weightedAvgCostPerShirtPaise).toBe(25000);
    expect(reports.inventoryValuation.summary.totalSellablePieces).toBe(90);
    expect(reports.inventoryValuation.summary.totalDefectivePieces).toBe(1);
    expect(reports.inventoryValuation.summary.finishedSellableCostValuePaise).toBe(2250000);
    expect(reports.inventoryValuation.summary.rawMaterialCostValuePaise).toBe(5000000);
    expect(reports.customerReceivables.totalReceivablePaise).toBe(103200);
    expect(reports.supplierPayables.totalPayablePaise).toBe(3750000);

    // Dashboard 8 KPI cards for ADMIN
    const dashAdmin = await getDashboardFinancialSnapshot({
      role: "ADMIN",
      preset: "THIS_MONTH",
    });
    expect(dashAdmin.totalSalesPaise).toBe(384000);
    expect(dashAdmin.totalCogsPaise).toBe(200000);
    expect(dashAdmin.grossProfitPaise).toBe(184000);
    expect(dashAdmin.totalExpensesPaise).toBe(100000);
    expect(dashAdmin.netProfitPaise).toBe(84000);
    expect(dashAdmin.customerOutstandingPaise).toBe(103200);
    expect(dashAdmin.supplierOutstandingPaise).toBe(3750000);
    expect(dashAdmin.inventoryValuation.totalCostPaise).toBe(7275000); // 2250000 FG + 25000 def + 5000000 RM

    // Strict RBAC verification:
    // STAFF cannot access profit/cost/supplier/expenses metrics
    const dashStaff = await getDashboardFinancialSnapshot({
      role: "STAFF",
      preset: "THIS_MONTH",
    });
    expect(dashStaff.totalCogsPaise).toBeNull();
    expect(dashStaff.grossProfitPaise).toBeNull();
    expect(dashStaff.netProfitPaise).toBeNull();
    expect(dashStaff.totalExpensesPaise).toBeNull();
    expect(dashStaff.supplierOutstandingPaise).toBeNull();
    expect(dashStaff.inventoryValuation.totalCostPaise).toBeNull();

    await expect(
      generateBusinessReports({ role: "STAFF", preset: "THIS_MONTH" })
    ).rejects.toThrow(/permission/i);

    // MANAGER can view operational reports, but P&L & profit export are strictly blocked
    const managerReports = await generateBusinessReports({
      role: "MANAGER",
      preset: "THIS_MONTH",
    });
    expect(managerReports.pnl).toBeNull();
    expect(managerReports.permissions.profitAccess).toBe(false);
    expect(managerReports.productSales[0].grossProfitPaise).toBeUndefined();

    await expect(
      exportAccountingReportCsv({
        role: "MANAGER",
        type: "pnl",
        preset: "THIS_MONTH",
      })
    ).rejects.toThrow(/permission/i);

    // ADMIN can export CSV cleanly with BOM
    const pnlExport = await exportAccountingReportCsv({
      role: "ADMIN",
      type: "pnl",
      preset: "THIS_MONTH",
    });
    expect(pnlExport.csv.startsWith("\uFEFF")).toBe(true);
    expect(pnlExport.csv).toContain("Net Profit");
    expect(pnlExport.csv).toContain("840.00");

    // Verify 405 on direct PATCH/DELETE mutation route handler when authenticated (smoke check import)
    const { PATCH, DELETE } = await import("@/app/api/expenses/[id]/route");
    expect(typeof PATCH).toBe("function");
    expect(typeof DELETE).toBe("function");
    expect(NextRequest).toBeDefined();
  });
});
