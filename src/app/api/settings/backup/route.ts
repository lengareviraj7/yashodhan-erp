import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { AuditLog, recordAuditLog } from "@/models/AuditLog";
import { Customer } from "@/models/Customer";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { Expense } from "@/models/Expense";
import { FabricPurchase } from "@/models/FabricPurchase";
import { InvoiceCounter } from "@/models/InvoiceCounter";
import { JobWorkOrder } from "@/models/JobWorkOrder";
import { PaymentReceipt } from "@/models/PaymentReceipt";
import { ProductionReceipt } from "@/models/ProductionReceipt";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { RawMaterial } from "@/models/RawMaterial";
import { SalesInvoice } from "@/models/SalesInvoice";
import { SalesReturn } from "@/models/SalesReturn";
import { getShopSettings } from "@/models/ShopSettings";
import { SizeSet } from "@/models/SizeSet";
import { StockMovement } from "@/models/StockMovement";
import { Supplier } from "@/models/Supplier";
import { SupplierPayment } from "@/models/SupplierPayment";
import { User } from "@/models/User";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("settings:edit");
    await dbConnect();

    const mode = request.nextUrl.searchParams.get("mode") ?? "download";

    if (mode === "summary") {
      const [
        productsCount,
        variantsCount,
        sizeSetsCount,
        rawMaterialsCount,
        suppliersCount,
        customersCount,
        purchasesCount,
        jobOrdersCount,
        productionReceiptsCount,
        invoicesCount,
        returnsCount,
        customerReceiptsCount,
        supplierPaymentsCount,
        expensesCount,
        movementsCount,
        auditLogsCount,
        lastBackups,
      ] = await Promise.all([
        ProductStyle.countDocuments({ isDeleted: false }),
        ProductVariant.countDocuments({ isDeleted: false }),
        SizeSet.countDocuments({ isDeleted: false }),
        RawMaterial.countDocuments({ isDeleted: false }),
        Supplier.countDocuments({ isDeleted: false }),
        Customer.countDocuments({ isDeleted: false }),
        FabricPurchase.countDocuments(),
        JobWorkOrder.countDocuments(),
        ProductionReceipt.countDocuments(),
        SalesInvoice.countDocuments(),
        SalesReturn.countDocuments(),
        PaymentReceipt.countDocuments(),
        SupplierPayment.countDocuments(),
        Expense.countDocuments(),
        StockMovement.countDocuments(),
        AuditLog.countDocuments(),
        AuditLog.find({ action: "DATA_BACKUP_EXPORTED" })
          .sort({ createdAt: -1 })
          .limit(5)
          .select("actorName actorUsername summary createdAt metadata")
          .lean(),
      ]);

      return NextResponse.json(
        {
          counts: {
            products: productsCount,
            variants: variantsCount,
            sizeSets: sizeSetsCount,
            rawMaterials: rawMaterialsCount,
            suppliers: suppliersCount,
            customers: customersCount,
            fabricPurchases: purchasesCount,
            jobWorkOrders: jobOrdersCount,
            productionReceipts: productionReceiptsCount,
            salesInvoices: invoicesCount,
            salesReturns: returnsCount,
            paymentReceipts: customerReceiptsCount,
            supplierPayments: supplierPaymentsCount,
            expenses: expensesCount,
            stockMovements: movementsCount,
            auditLogs: auditLogsCount,
          },
          recentBackups: lastBackups.map((b) => ({
            _id: b._id.toString(),
            actorName: b.actorName,
            actorUsername: b.actorUsername,
            summary: b.summary,
            createdAt: b.createdAt.toISOString(),
          })),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const [
      settings,
      users,
      productStyles,
      productVariants,
      sizeSets,
      rawMaterials,
      suppliers,
      customers,
      fabricPurchases,
      jobWorkOrders,
      productionReceipts,
      salesInvoices,
      salesReturns,
      paymentReceipts,
      supplierPayments,
      expenses,
      stockMovements,
      customerLedgerEntries,
      invoiceCounters,
    ] = await Promise.all([
      getShopSettings(),
      User.find({ isDeleted: false })
        .select("-passwordHash -__v")
        .sort({ createdAt: 1 })
        .lean(),
      ProductStyle.find().lean(),
      ProductVariant.find().lean(),
      SizeSet.find().lean(),
      RawMaterial.find().lean(),
      Supplier.find().lean(),
      Customer.find().lean(),
      FabricPurchase.find().lean(),
      JobWorkOrder.find().lean(),
      ProductionReceipt.find().lean(),
      SalesInvoice.find().lean(),
      SalesReturn.find().lean(),
      PaymentReceipt.find().lean(),
      SupplierPayment.find().lean(),
      Expense.find().lean(),
      StockMovement.find().sort({ createdAt: -1 }).limit(10000).lean(),
      CustomerLedgerEntry.find().sort({ entryDate: -1 }).limit(10000).lean(),
      InvoiceCounter.find().lean(),
    ]);

    // Explicitly strip any credential or token fields from exported users
    const safeUsers = users.map((u) => ({
      _id: u._id,
      username: u.username,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    const exportedAt = new Date().toISOString();
    const dateStamp = exportedAt.slice(0, 10);
    const totalRecords =
      safeUsers.length +
      productStyles.length +
      productVariants.length +
      sizeSets.length +
      rawMaterials.length +
      suppliers.length +
      customers.length +
      fabricPurchases.length +
      jobWorkOrders.length +
      productionReceipts.length +
      salesInvoices.length +
      salesReturns.length +
      paymentReceipts.length +
      supplierPayments.length +
      expenses.length +
      stockMovements.length +
      customerLedgerEntries.length;

    await recordAuditLog({
      actor,
      action: "DATA_BACKUP_EXPORTED",
      entityType: "SYSTEM_BACKUP",
      entityId: "FULL_JSON",
      entityLabel: `Backup ${dateStamp}`,
      summary: `${actor.name} exported authorized JSON database backup (${totalRecords} records)`,
      metadata: {
        exportedAt,
        totalRecords,
        invoicesCount: salesInvoices.length,
        customersCount: customers.length,
        productsCount: productStyles.length,
      },
    });

    const payload = {
      schemaVersion: "vastraflow-erp-backup-v1",
      exportedAt,
      exportedBy: {
        id: actor.id,
        username: actor.username,
        name: actor.name,
        role: actor.role,
      },
      companyName: settings.companyName,
      counts: {
        shopSettings: settings ? 1 : 0,
        users: safeUsers.length,
        productStyles: productStyles.length,
        productVariants: productVariants.length,
        sizeSets: sizeSets.length,
        rawMaterials: rawMaterials.length,
        suppliers: suppliers.length,
        customers: customers.length,
        fabricPurchases: fabricPurchases.length,
        jobWorkOrders: jobWorkOrders.length,
        productionReceipts: productionReceipts.length,
        salesInvoices: salesInvoices.length,
        salesReturns: salesReturns.length,
        paymentReceipts: paymentReceipts.length,
        supplierPayments: supplierPayments.length,
        expenses: expenses.length,
        stockMovements: stockMovements.length,
        customerLedgerEntries: customerLedgerEntries.length,
        invoiceCounters: invoiceCounters.length,
      },
      collections: {
        shopSettings: settings,
        users: safeUsers,
        productStyles,
        productVariants,
        sizeSets,
        rawMaterials,
        suppliers,
        customers,
        fabricPurchases,
        jobWorkOrders,
        productionReceipts,
        salesInvoices,
        salesReturns,
        paymentReceipts,
        supplierPayments,
        expenses,
        stockMovements,
        customerLedgerEntries,
        invoiceCounters,
      },
    };

    const jsonBody = JSON.stringify(payload, null, 2);

    return new NextResponse(jsonBody, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="vastraflow-backup-${dateStamp}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
