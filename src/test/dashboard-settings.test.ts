import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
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
import {
  AuditLog,
  Customer,
  Expense,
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
  StockMovement,
  Supplier,
  SupplierPayment,
  User,
  getShopSettings,
  hashPassword,
} from "@/models";
import { getOperationalDashboardSnapshot } from "@/services/dashboard.service";
import {
  GET as settingsGet,
  PUT as settingsPut,
} from "@/app/api/settings/route";
import { PATCH as sizesPatch } from "@/app/api/settings/sizes/route";
import {
  GET as catalogGet,
  PATCH as catalogPatch,
} from "@/app/api/settings/catalog/route";
import { GET as backupGet } from "@/app/api/settings/backup/route";
import { buildTaxSelectOptions } from "@/lib/domain/settings-defaults";
import type { UserRole } from "@/types/next-auth";

async function seedUser(role: UserRole = "ADMIN") {
  const passwordHash = await hashPassword("VastraFlow@2026");
  const u = await User.create({
    username: `ds_${role.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${role} Tester`,
    passwordHash,
    role,
    isActive: true,
    sessionVersion: 1,
  });
  return u;
}

function setSessionForUser(user: {
  _id: { toString(): string };
  username: string;
  name: string;
  role: UserRole;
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
    expires: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

describe("Operational Dashboard & Settings Administration Module", () => {
  beforeEach(() => {
    mockSessionHolder.value = null;
  });

  it("computes real KPI summary cards, 6 chart datasets, 5 recent activity feeds, 5 alert categories, and enforces strict RBAC redaction for STAFF", async () => {
    await dbConnect();
    const admin = await seedUser("ADMIN");

    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const pastDueDate = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

    await getShopSettings();

    // 1. Styles & Variants (with explicit bottleneck for Complete Sets Available and low stock)
    const linenStyle = await ProductStyle.create({
      styleCode: "LN001",
      name: "Linen Shirt",
      fabricType: "Linen",
      hsnCode: "6205",
      gstRate: 5,
      status: "ACTIVE",
      createdBy: admin._id,
    });

    const vS = await ProductVariant.create({
      productStyleId: linenStyle._id,
      sku: "LN001-BLK-S",
      color: "Black",
      size: "S",
      currentStock: 10,
      defectiveStock: 1,
      minStockLevel: 10, // low stock <= 10!
      costPricePaise: 25_000,
      wholesaleRatePaise: 32_000,
      isActive: true,
    });
    const vM = await ProductVariant.create({
      productStyleId: linenStyle._id,
      sku: "LN001-BLK-M",
      color: "Black",
      size: "M",
      currentStock: 12,
      minStockLevel: 10,
      costPricePaise: 26_000,
      wholesaleRatePaise: 34_000,
      isActive: true,
    });
    const vL = await ProductVariant.create({
      productStyleId: linenStyle._id,
      sku: "LN001-BLK-L",
      color: "Black",
      size: "L",
      currentStock: 6, // bottleneck: FLOOR(6 / 1) = 6 sets, also low stock <= 10!
      minStockLevel: 10,
      costPricePaise: 27_000,
      wholesaleRatePaise: 36_000,
      isActive: true,
    });

    const sizeSet = await SizeSet.create({
      productStyleId: linenStyle._id,
      setName: "Linen Black Standard",
      setCode: "LN001-BLK-STD",
      color: "Black",
      isDefault: true,
      isActive: true,
      items: [
        { productVariantId: vS._id, sku: vS.sku, size: "S", qty: 1 },
        { productVariantId: vM._id, sku: vM.sku, size: "M", qty: 1 },
        { productVariantId: vL._id, sku: vL.sku, size: "L", qty: 1 },
      ],
    });

    // 2. Customer + Unpaid / Overdue Invoices + Receipt
    const customer = await Customer.create({
      customerCode: "CUST-001",
      shopName: "Sai Collection",
      ownerName: "Rahul Patil",
      phone: "9876543210",
      village: "Vita",
      city: "Sangli",
      totalInvoicedPaise: 150_000,
      totalPaidPaise: 50_000,
      outstandingBalancePaise: 100_000,
      isActive: true,
    });

    const todayInv = await SalesInvoice.create({
      invoiceNumber: "VFL-0001",
      customerId: customer._id,
      customerName: customer.shopName,
      customerPhone: customer.phone,
      customerVillage: customer.village,
      invoiceDate: now,
      dueDate: pastDueDate, // overdue alert trigger
      isInterState: false,
      taxMode: "EXCLUSIVE",
      totalPieces: 6,
      grossAmountPaise: 90_000,
      discountPaise: 0,
      subtotalTaxablePaise: 90_000,
      cgstPaise: 2_250,
      sgstPaise: 2_250,
      igstPaise: 0,
      totalGstPaise: 4_500,
      roundOffPaise: 0,
      grandTotalPaise: 94_500,
      totalCogsPaise: 60_000,
      paidAmountPaise: 50_000,
      returnedAmountPaise: 0,
      balanceDuePaise: 44_500,
      paymentMode: "UPI",
      paymentStatus: "PARTIAL",
      status: "ISSUED",
      looseLines: [
        {
          productVariantId: vM._id,
          productStyleId: linenStyle._id,
          sku: vM.sku,
          styleCode: linenStyle.styleCode,
          productName: linenStyle.name,
          color: "Black",
          size: "M",
          quantity: 3,
          ratePerPiecePaise: 30_000,
          costPerPiecePaise: 20_000,
          grossAmountPaise: 90_000,
          discountPaise: 0,
          gstRate: 5,
          taxableAmountPaise: 90_000,
          cgstPaise: 2_250,
          sgstPaise: 2_250,
          igstPaise: 0,
          lineTotalPaise: 94_500,
        },
      ],
      sizeSetLines: [
        {
          sizeSetId: sizeSet._id,
          setCode: sizeSet.setCode,
          productStyleId: linenStyle._id,
          styleCode: linenStyle.styleCode,
          productName: linenStyle.name,
          color: "Black",
          setName: sizeSet.setName,
          setCount: 1,
          piecesPerSet: 3,
          totalPieces: 3,
          setRatePaise: 102_000,
          grossAmountPaise: 0,
          discountPaise: 0,
          gstRate: 5,
          taxableAmountPaise: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          lineTotalPaise: 0,
          variantBreakdown: [
            {
              productVariantId: vS._id,
              sku: vS.sku,
              size: "S",
              qtyPerSet: 1,
              totalQty: 1,
              ratePerPiecePaise: 32_000,
              costPerPiecePaise: 25_000,
            },
            {
              productVariantId: vM._id,
              sku: vM.sku,
              size: "M",
              qtyPerSet: 1,
              totalQty: 1,
              ratePerPiecePaise: 34_000,
              costPerPiecePaise: 26_000,
            },
            {
              productVariantId: vL._id,
              sku: vL.sku,
              size: "L",
              qtyPerSet: 1,
              totalQty: 1,
              ratePerPiecePaise: 36_000,
              costPerPiecePaise: 27_000,
            },
          ],
        },
      ],
      createdBy: admin._id,
      createdByName: admin.name,
    });

    await SalesReturn.create({
      returnNumber: "SRN-0001",
      salesInvoiceId: todayInv._id,
      originalInvoiceNumber: todayInv.invoiceNumber,
      customerId: customer._id,
      customerName: customer.shopName,
      returnDate: yesterday,
      subtotalTaxablePaise: 10_000,
      totalGstPaise: 500,
      roundOffPaise: 0,
      totalReturnPaise: 10_500,
      refundMode: "ADJUST_BALANCE",
      reason: "Minor stitching exchange",
      status: "POSTED",
      items: [
        {
          productVariantId: vM._id,
          sku: vM.sku,
          productName: linenStyle.name,
          color: "Black",
          size: "M",
          returnedQty: 1,
          ratePerPiecePaise: 10_000,
          costPerPiecePaise: 8_000,
          gstRate: 5,
          taxableAmountPaise: 10_000,
          cgstPaise: 250,
          sgstPaise: 250,
          igstPaise: 0,
          lineTotalPaise: 10_500,
          restockable: true,
        },
      ],
      createdBy: admin._id,
      createdByName: admin.name,
    });

    await PaymentReceipt.create({
      receiptNumber: "RCP-0001",
      customerId: customer._id,
      customerName: customer.shopName,
      receiptDate: now,
      amountPaise: 50_000,
      paymentMode: "UPI",
      status: "POSTED",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    // 3. Supplier, Raw Material, Purchase & Supplier Payment
    const supplier = await Supplier.create({
      name: "Kaveri Mills",
      partyType: "FABRIC_SUPPLIER",
      city: "Ichalkaranji",
      phone: "9822001122",
      outstandingPayablePaise: 250_000,
      isActive: true,
    });
    const rawFab = await RawMaterial.create({
      code: "FAB-LN-WHT",
      name: "Belgian Linen 60s",
      materialType: "FABRIC",
      fabricType: "Linen",
      color: "White",
      unit: "METER",
      currentStock: 120,
      reorderLevel: 50,
      avgCostPerUnitPaise: 14_000,
      isActive: true,
    });
    await FabricPurchase.create({
      purchaseNumber: "PUR-0001",
      supplierId: supplier._id,
      supplierName: supplier.name,
      supplierInvoiceNo: "KM-902",
      purchaseDate: now,
      isInterState: false,
      items: [
        {
          rawMaterialId: rawFab._id,
          code: rawFab.code,
          materialName: rawFab.name,
          color: rawFab.color,
          unit: "METER",
          hsnCode: "5208",
          quantity: 100,
          ratePerUnitPaise: 14_000,
          gstRate: 5,
          taxableAmountPaise: 1_400_000,
          cgstAmountPaise: 35_000,
          sgstAmountPaise: 35_000,
          igstAmountPaise: 0,
          lineTotalPaise: 1_470_000,
        },
      ],
      subtotalTaxablePaise: 1_400_000,
      discountPaise: 0,
      otherChargesPaise: 0,
      totalGstPaise: 70_000,
      roundOffPaise: 0,
      grandTotalPaise: 1_470_000,
      paidAmountPaise: 1_220_000,
      paymentMode: "BANK_TRANSFER",
      balancePayablePaise: 250_000,
      status: "POSTED",
      createdBy: admin._id,
      createdByName: admin.name,
    });
    await SupplierPayment.create({
      paymentNumber: "PAY-0001",
      supplierId: supplier._id,
      supplierName: supplier.name,
      paymentDate: now,
      amountPaise: 100_000,
      paymentMode: "BANK_TRANSFER",
      status: "POSTED",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    // 4. Job Worker, Overdue Pending JobWorkOrder & Unsettled ProductionReceipt
    const jobWorker = await Supplier.create({
      name: "Shree Stitching Unit",
      partyType: "JOB_WORKER",
      city: "Solapur",
      phone: "9811223344",
      defaultStitchingRatePaise: 5_000,
      outstandingPayablePaise: 45_000,
      isActive: true,
    });

    const jobOrder = await JobWorkOrder.create({
      challanNumber: "JOB-0001",
      jobWorkerId: jobWorker._id,
      jobWorkerName: jobWorker.name,
      productStyleId: linenStyle._id,
      styleCode: linenStyle.styleCode,
      productName: linenStyle.name,
      issueDate: pastDueDate,
      expectedReturnDate: pastDueDate, // overdue alert trigger
      rawMaterialsIssued: [
        {
          rawMaterialId: rawFab._id,
          materialCode: rawFab.code,
          materialName: rawFab.name,
          unit: "METER",
          quantityIssued: 150,
          costPerUnitPaise: 14_000,
          totalCostPaise: 2_100_000,
        },
      ],
      targetVariants: [
        {
          productVariantId: vL._id,
          sku: vL.sku,
          color: vL.color,
          size: vL.size,
          plannedQty: 100,
          receivedQty: 40,
          rejectedQty: 2,
        },
      ],
      agreedStitchingRatePerPiecePaise: 5_000,
      status: "IN_PROGRESS",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    await ProductionReceipt.create({
      receiptNumber: "PRD-0001",
      jobWorkOrderId: jobOrder._id,
      challanNumber: jobOrder.challanNumber,
      jobWorkerId: jobWorker._id,
      jobWorkerName: jobWorker.name,
      productStyleId: linenStyle._id,
      receiptDate: now,
      items: [
        {
          productVariantId: vL._id,
          sku: vL.sku,
          color: vL.color,
          size: vL.size,
          acceptedQty: 40,
          rejectedQty: 2,
          fabricCostPerPiecePaise: 15_000,
          stitchingRatePerPiecePaise: 5_000,
          overheadCostPerPiecePaise: 0,
          unitCostPaise: 20_000,
        },
      ],
      fabricConsumedCostPaise: 600_000,
      accessoriesCostPaise: 0,
      stitchingChargePaise: 200_000,
      packagingCostPaise: 0,
      transportCostPaise: 0,
      otherFinishingCostPaise: 0,
      totalBatchCostPaise: 800_000,
      allocatedCostPerGoodShirtPaise: 20_000,
      totalPayablePaise: 200_000,
      paidAmountPaise: 155_000,
      balancePayablePaise: 45_000, // triggers unprocessed/unsettled receipt alert!
      status: "POSTED",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    // 5. Expenses & Stock Movements
    await Expense.create({
      expenseNumber: "EXP-0001",
      category: "SALARY_WAGES",
      title: "Tailor master advance",
      description: "Stitching floor staff advance",
      expenseDate: now,
      amountPaise: 150_000,
      gstAmountPaise: 0,
      totalAmountPaise: 150_000,
      paymentMode: "UPI",
      status: "POSTED",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    await StockMovement.create([
      {
        itemType: "RAW_MATERIAL",
        stockBucket: "SELLABLE",
        rawMaterialId: rawFab._id,
        skuLabel: `${rawFab.code} (${rawFab.name})`,
        movementType: "JOB_ISSUE",
        quantityDelta: -150,
        balanceAfter: 120,
        unit: "METER",
        unitCostPaise: 14_000,
        totalValuePaise: 2_100_000,
        referenceType: "JOB_WORK_ORDER",
        referenceId: jobOrder._id,
        referenceNumber: jobOrder.challanNumber,
        createdBy: admin._id,
        createdByName: admin.name,
      },
      {
        itemType: "FINISHED_GOOD",
        stockBucket: "SELLABLE",
        productStyleId: linenStyle._id,
        productVariantId: vL._id,
        color: vL.color,
        size: vL.size,
        skuLabel: vL.sku,
        movementType: "SALE_OUT",
        quantityDelta: -1,
        balanceAfter: 6,
        unit: "PIECE",
        unitCostPaise: 27_000,
        totalValuePaise: 27_000,
        referenceType: "SALES_INVOICE",
        referenceId: todayInv._id,
        referenceNumber: todayInv.invoiceNumber,
        createdBy: admin._id,
        createdByName: admin.name,
      },
    ]);

    // ADMIN snapshot
    const adminSnap = await getOperationalDashboardSnapshot({
      role: "ADMIN",
      preset: "THIS_MONTH",
      now,
    });

    // Summary Cards (Net Sales excl. GST = 90,000 paise)
    expect(adminSnap.summary.todaysSalesPaise).toBe(90_000);
    expect(adminSnap.summary.todaysInvoicesCount).toBe(1);
    expect(adminSnap.summary.totalOutstandingPaise).toBe(100_000);
    expect(adminSnap.summary.availableShirtsCount).toBe(28); // 10 + 12 + 6
    expect(adminSnap.summary.completeSetsAvailable).toBe(6); // FLOOR(6 / 1)
    expect(adminSnap.summary.monthlyGrossProfitPaise).not.toBeNull();
    expect(adminSnap.summary.lowStockProductsCount).toBe(2); // vS (10) and vL (6)

    // 6 Charts
    expect(adminSnap.charts.dailySalesLast7Days).toHaveLength(7);
    expect(adminSnap.charts.monthlySalesLast6Months).toHaveLength(6);
    expect(adminSnap.charts.productWiseSales[0]?.styleCode).toBe("LN001");
    expect(adminSnap.charts.topSellingDesigns.length).toBeGreaterThanOrEqual(1);
    expect(adminSnap.charts.sizeWiseSales.map((s) => s.size)).toContain("M");
    expect(adminSnap.charts.expenseDistribution[0]?.category).toBe("SALARY_WAGES");

    // 5 Recent Activity Feeds & 5 Alerts
    expect(adminSnap.recentActivity.recentInvoices.length).toBe(1);
    expect(adminSnap.recentActivity.recentPayments.length).toBe(2); // 1 customer receipt + 1 supplier payment
    expect(adminSnap.recentActivity.recentProductionReceipts.length).toBe(1);
    expect(adminSnap.recentActivity.recentPurchases.length).toBe(1);
    expect(adminSnap.recentActivity.importantStockMovements.length).toBe(2);

    expect(adminSnap.alerts.lowStockSizes.length).toBe(2);
    expect(adminSnap.alerts.pendingProductionOrders[0]?.isOverdue).toBe(true);
    expect(adminSnap.alerts.unpaidCustomerBalances[0]?.overdueAmountPaise).toBe(44_500);
    expect(adminSnap.alerts.outstandingSupplierPayments[0]?.name).toBe("Kaveri Mills");
    expect(
      adminSnap.alerts.unprocessedProductionReceipts.some(
        (r) => r.kind === "AWAITING_RECEIPT"
      )
    ).toBe(true);
    expect(
      adminSnap.alerts.unprocessedProductionReceipts.some(
        (r) => r.kind === "UNSETTLED_RECEIPT"
      )
    ).toBe(true);

    // STAFF RBAC Redaction check
    const staffSnap = await getOperationalDashboardSnapshot({
      role: "STAFF",
      preset: "THIS_MONTH",
      now,
    });
    expect(staffSnap.summary.monthlyGrossProfitPaise).toBeNull();
    expect(staffSnap.charts.expenseDistribution).toEqual([]);
    expect(staffSnap.recentActivity.recentPurchases).toEqual([]);
    expect(staffSnap.recentActivity.recentProductionReceipts).toEqual([]);
    expect(staffSnap.alerts.outstandingSupplierPayments).toEqual([]);
    expect(staffSnap.alerts.pendingProductionOrders).toEqual([]);
    expect(staffSnap.alerts.unprocessedProductionReceipts).toEqual([]);
    expect(
      staffSnap.recentActivity.importantStockMovements.every(
        (m) => m.itemType === "FINISHED_GOOD"
      )
    ).toBe(true);
    expect(staffSnap.permissions.canViewExpenses).toBe(false);
    expect(staffSnap.permissions.canViewBilling).toBe(true);
  });

  it("persists extended Business, Tax Category, Size Catalog, and System settings via /api/settings and /api/settings/sizes", async () => {
    await dbConnect();
    const admin = await seedUser("ADMIN");
    const staff = await seedUser("STAFF");

    // 1. STAFF blocked from settings APIs
    setSessionForUser(staff);
    const staffGetRes = await settingsGet();
    expect(staffGetRes.status).toBe(403);

    // 2. ADMIN saves full Business, Tax Categories & System settings
    setSessionForUser(admin);
    const putReq = new NextRequest("http://localhost:3000/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: "Yashodhan Textiles",
        businessCategory: "Shirt Manufacturer & Wholesaler",
        tagline: "Finest Linen & Cotton Shirts",
        logoUrl: "",
        ownerName: "Suresh Kulkarni",
        phone: "9876500001",
        email: "sales@yashodhan.in",
        address: "Plot 18, Textile Park",
        village: "Kabnur",
        city: "Ichalkaranji",
        state: "Maharashtra",
        stateCode: "27",
        pincode: "416116",
        gstin: "27ABCDE1234F1Z5",
        gstEnabled: true,
        defaultGstRate: 12,
        taxCategories: [
          {
            code: "EXEMPT_0",
            name: "GST Exempt (0%)",
            hsnCode: "6205",
            gstRate: 0,
            description: "Zero-rated items",
            isDefault: false,
            isActive: true,
          },
          {
            code: "APPAREL_5",
            name: "Standard Apparel (5%)",
            hsnCode: "6205",
            gstRate: 5,
            description: "Garments up to ₹1000",
            isDefault: false,
            isActive: true,
          },
          {
            code: "PREMIUM_12",
            name: "Premium Shirts (12%)",
            hsnCode: "6205",
            gstRate: 12,
            description: "Garments above ₹1000",
            isDefault: true,
            isActive: true,
          },
        ],
        taxMode: "EXCLUSIVE",
        roundOffEnabled: true,
        defaultPrintFormat: "A4",
        invoiceShowSizeBreakdown: true,
        invoiceShowBankDetails: true,
        upiId: "yashodhan@upi",
        upiName: "Yashodhan Textiles",
        bankName: "Bank of India",
        bankAccountNo: "1234567890",
        bankIfsc: "BKID0001234",
        invoicePrefix: "YSH",
        jobChallanPrefix: "JOB",
        purchasePrefix: "PUR",
        productionReceiptPrefix: "PRD",
        returnPrefix: "SRN",
        receiptPrefix: "RCP",
        paymentPrefix: "PAY",
        expensePrefix: "EXP",
        defaultSizes: ["S", "M", "L", "XL", "XXL", "3XL"],
        lowStockThreshold: 12,
        rawMaterialLowStockThreshold: 60,
        defaultCreditDays: 30,
        currency: "INR",
        dateFormat: "DD MMM YYYY",
        timeZone: "Asia/Kolkata",
        defaultPaymentMethod: "UPI",
        termsAndConditions: "Subject to Ichalkaranji jurisdiction.",
        returnPolicy: "7 day exchange on defective pieces.",
      }),
    });

    const putRes = await settingsPut(putReq);
    expect(putRes.status).toBe(200);
    const putData = await putRes.json();
    expect(putData.settings.village).toBe("Kabnur");
    expect(putData.settings.pincode).toBe("416116");
    expect(putData.settings.defaultPrintFormat).toBe("A4");
    expect(putData.settings.defaultPaymentMethod).toBe("UPI");
    expect(putData.settings.dateFormat).toBe("DD MMM YYYY");
    expect(putData.settings.rawMaterialLowStockThreshold).toBe(60);

    // Dynamic tax options builder consumes saved taxCategories cleanly
    const taxOpts = buildTaxSelectOptions(putData.settings.taxCategories);
    expect(taxOpts.map((t) => t.gstRate)).toEqual([0, 5, 12]);

    // 3. Size Settings: Create 4XL, reorder M first, deactivate 3XL, confirm defaultSizes stays strictly synced
    const sizeReq = new NextRequest("http://localhost:3000/api/settings/sizes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sizeCatalog: [
          { code: "M", label: "Medium", isActive: true, sortOrder: 0 },
          { code: "S", label: "Small", isActive: true, sortOrder: 1 },
          { code: "L", label: "Large", isActive: true, sortOrder: 2 },
          { code: "XL", label: "XL", isActive: true, sortOrder: 3 },
          { code: "XXL", label: "XXL", isActive: true, sortOrder: 4 },
          { code: "3XL", label: "3XL", isActive: false, sortOrder: 5 },
          { code: "4XL", label: "4XL Big Size", isActive: true, sortOrder: 6 },
        ],
      }),
    });
    const sizeRes = await sizesPatch(sizeReq);
    expect(sizeRes.status).toBe(200);
    const sizeData = await sizeRes.json();
    expect(sizeData.defaultSizes).toEqual(["M", "S", "L", "XL", "XXL", "4XL"]);
    expect(
      sizeData.sizeCatalog.find((s: { code: string; isActive: boolean }) => s.code === "3XL")?.isActive
    ).toBe(false);
  });

  it("enforces ADMIN-only JSON backup download, strips passwordHash, and records DATA_BACKUP_EXPORTED audit log", async () => {
    await dbConnect();
    const admin = await seedUser("ADMIN");
    const manager = await seedUser("MANAGER");

    // MANAGER is blocked from full backup export
    setSessionForUser(manager);
    const blockedRes = await backupGet(
      new NextRequest("http://localhost:3000/api/settings/backup")
    );
    expect(blockedRes.status).toBe(403);

    // ADMIN downloads full JSON backup
    setSessionForUser(admin);
    const dlRes = await backupGet(
      new NextRequest("http://localhost:3000/api/settings/backup")
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toContain("application/json");
    expect(dlRes.headers.get("content-disposition")).toContain(
      "vastraflow-backup-"
    );

    const jsonText = await dlRes.text();
    expect(jsonText).not.toContain("passwordHash");
    const parsed = JSON.parse(jsonText) as {
      schemaVersion: string;
      collections: { users: Array<Record<string, unknown>> };
    };
    expect(parsed.schemaVersion).toBe("vastraflow-erp-backup-v1");
    expect(parsed.collections.users.length).toBeGreaterThanOrEqual(2);
    expect(parsed.collections.users[0]).not.toHaveProperty("passwordHash");

    // AuditLog recorded
    const audit = await AuditLog.findOne({ action: "DATA_BACKUP_EXPORTED" })
      .sort({ createdAt: -1 })
      .lean();
    expect(audit).not.toBeNull();
    expect(audit?.actorUsername).toBe(admin.username);

    // Summary endpoint reflects counts & recentBackups
    const sumRes = await backupGet(
      new NextRequest("http://localhost:3000/api/settings/backup?mode=summary")
    );
    expect(sumRes.status).toBe(200);
    const sumData = (await sumRes.json()) as {
      recentBackups: Array<{ actorUsername: string }>;
      counts: Record<string, number>;
    };
    expect(sumData.recentBackups.length).toBeGreaterThanOrEqual(1);
    expect(typeof sumData.counts.auditLogs).toBe("number");
  });

  it("persists dynamic catalog master options (categories, fabrics, colours, sleeves, fits) and merges DB values dynamically", async () => {
    await dbConnect();
    const admin = await seedUser("ADMIN");
    const staff = await seedUser("STAFF");
    await getShopSettings();

    // Seed a product & raw material using custom attributes outside defaults
    const customStyle = await ProductStyle.create({
      styleCode: "KRT-901",
      name: "Kurta Collar Shirt",
      category: "Festive",
      fabricType: "Khadi Linen",
      sleeveType: "THREE_QUARTER",
      fitType: "RELAXED_FIT",
      hsnCode: "6205",
      gstRate: 5,
      status: "ACTIVE",
      createdBy: admin._id,
    });
    await ProductVariant.create({
      productStyleId: customStyle._id,
      sku: "KRT-901-SAGE-M",
      color: "Sage Green",
      size: "M",
      wholesaleRatePaise: 45000,
      costPricePaise: 28000,
      currentStock: 10,
      minStockLevel: 5,
      isActive: true,
    });
    await RawMaterial.create({
      code: "FAB-KHD-SAGE",
      name: "Khadi Linen Sage",
      fabricType: "Giza Blend",
      color: "Ivory Cream",
      unit: "METER",
      currentStock: 50,
      avgCostPerUnitPaise: 18000,
    });

    // STAFF cannot mutate catalog settings
    setSessionForUser(staff);
    const staffPatch = await catalogPatch(
      new NextRequest("http://localhost:3000/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productCategories: ["OnlyOne"] }),
      })
    );
    expect(staffPatch.status).toBe(403);

    // ADMIN updates catalog master lists
    setSessionForUser(admin);
    const patchRes = await catalogPatch(
      new NextRequest("http://localhost:3000/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCategories: ["Formal", "Kurta Wear"],
          fabricTypes: ["Linen", "Bamboo Cotton"],
          colorCatalog: ["Ivory", "Charcoal"],
          sleeveTypes: [{ code: "ROLL_UP", label: "Roll-Up Sleeve" }],
          fitTypes: [{ code: "COMFORT_FIT", label: "Comfort Fit" }],
        }),
      })
    );
    expect(patchRes.status).toBe(200);

    // Merged GET returns both configured master options and observed DB options
    const getRes = await catalogGet();
    expect(getRes.status).toBe(200);
    const catalogData = await getRes.json();

    expect(catalogData.productCategories).toEqual(["Formal", "Kurta Wear"]);
    expect(catalogData.mergedCategories).toContain("Festive");
    expect(catalogData.mergedCategories).toContain("Kurta Wear");
    expect(catalogData.mergedFabrics).toContain("Bamboo Cotton");
    expect(catalogData.mergedFabrics).toContain("Giza Blend");
    expect(catalogData.mergedColors).toContain("Charcoal");
    expect(catalogData.mergedColors).toContain("Sage Green");
    expect(catalogData.mergedColors).toContain("Ivory Cream");
    expect(
      catalogData.mergedSleeveTypes.some(
        (s: { code: string }) => s.code === "THREE_QUARTER"
      )
    ).toBe(true);
    expect(
      catalogData.mergedFitTypes.some(
        (f: { code: string }) => f.code === "RELAXED_FIT"
      )
    ).toBe(true);
  });
});
