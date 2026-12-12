import { dbConnect } from "@/lib/db";
import { getAuthenticatedPageUser } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { AuditLog } from "@/models/AuditLog";
import { Customer } from "@/models/Customer";
import { Expense } from "@/models/Expense";
import { FabricPurchase } from "@/models/FabricPurchase";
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
import {
  SettingsClient,
  type SettingsDataSummaryDTO,
  type SettingsDTO,
  type UserDTO,
} from "@/components/settings/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const actor = await getAuthenticatedPageUser();
  await dbConnect();

  const canViewSettings = hasPermission(actor.role, "settings:view");
  const canEditSettings = hasPermission(actor.role, "settings:edit");
  const canManageUsers = hasPermission(actor.role, "users:manage");

  const [settings, rawUsers, initialDataSummary] = await Promise.all([
    canViewSettings ? getShopSettings() : Promise.resolve(null),
    canManageUsers
      ? User.find({ isDeleted: false })
          .select("-passwordHash")
          .sort({ createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    canEditSettings
      ? (async (): Promise<SettingsDataSummaryDTO> => {
          const [
            products,
            variants,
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
            auditLogs,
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
              .select("actorName actorUsername summary createdAt")
              .lean(),
          ]);

          return {
            counts: {
              products,
              variants,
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
              auditLogs,
            },
            recentBackups: lastBackups.map((b) => ({
              _id: b._id.toString(),
              actorName: b.actorName,
              actorUsername: b.actorUsername,
              summary: b.summary,
              createdAt: b.createdAt.toISOString(),
            })),
          };
        })()
      : Promise.resolve(null),
  ]);

  const initialSettings: SettingsDTO | null = settings
    ? {
        companyName: settings.companyName,
        businessCategory:
          settings.businessCategory ?? "Shirt Manufacturer & Wholesaler",
        tagline: settings.tagline ?? "",
        logoUrl: settings.logoUrl ?? "",
        ownerName: settings.ownerName ?? "",
        phone: settings.phone ?? "",
        email: settings.email ?? "",
        address: settings.address ?? "",
        village: settings.village ?? "",
        city: settings.city ?? "",
        state: settings.state ?? "Maharashtra",
        stateCode: settings.stateCode ?? "27",
        pincode: settings.pincode ?? "",
        gstin: settings.gstin ?? "",
        gstEnabled: settings.gstEnabled ?? true,
        defaultGstRate: settings.defaultGstRate ?? 5,
        taxCategories: (settings.taxCategories ?? []).map((t) => ({
          code: t.code,
          name: t.name,
          hsnCode: t.hsnCode || "6205",
          gstRate: t.gstRate,
          description: t.description || "",
          isDefault: Boolean(t.isDefault),
          isActive: Boolean(t.isActive),
        })),
        taxMode: settings.taxMode ?? "EXCLUSIVE",
        roundOffEnabled: settings.roundOffEnabled ?? true,
        defaultPrintFormat: settings.defaultPrintFormat ?? "CLASSIC",
        invoiceShowSizeBreakdown: settings.invoiceShowSizeBreakdown ?? true,
        invoiceShowBankDetails: settings.invoiceShowBankDetails ?? true,
        upiId: settings.upiId ?? "",
        upiName: settings.upiName ?? settings.companyName,
        bankName: settings.bankName ?? "",
        bankAccountNo: settings.bankAccountNo ?? "",
        bankIfsc: settings.bankIfsc ?? "",
        invoicePrefix: settings.invoicePrefix,
        jobChallanPrefix: settings.jobChallanPrefix,
        purchasePrefix: settings.purchasePrefix,
        productionReceiptPrefix: settings.productionReceiptPrefix ?? "PRD",
        returnPrefix: settings.returnPrefix,
        receiptPrefix: settings.receiptPrefix,
        paymentPrefix: settings.paymentPrefix,
        expensePrefix: settings.expensePrefix,
        defaultSizes: settings.defaultSizes,
        sizeCatalog: (settings.sizeCatalog ?? []).map((s, idx) => ({
          code: s.code,
          label: s.label,
          isActive: Boolean(s.isActive),
          sortOrder: typeof s.sortOrder === "number" ? s.sortOrder : idx,
        })),
        productCategories: settings.productCategories,
        fabricTypes: settings.fabricTypes,
        colorCatalog: settings.colorCatalog,
        sleeveTypes: settings.sleeveTypes.map((o) => ({
          code: o.code,
          label: o.label,
        })),
        fitTypes: settings.fitTypes.map((o) => ({
          code: o.code,
          label: o.label,
        })),
        lowStockThreshold: settings.lowStockThreshold,
        rawMaterialLowStockThreshold:
          settings.rawMaterialLowStockThreshold ?? 50,
        defaultCreditDays: settings.defaultCreditDays ?? 15,
        currency: settings.currency ?? "INR",
        dateFormat: settings.dateFormat ?? "DD/MM/YYYY",
        timeZone: settings.timeZone ?? "Asia/Kolkata",
        defaultPaymentMethod: settings.defaultPaymentMethod ?? "CASH",
        termsAndConditions: settings.termsAndConditions ?? "",
        returnPolicy: settings.returnPolicy ?? "",
        ...(settings.whatsappSettings
          ? {
              whatsappSettings: {
                invoiceTemplate: settings.whatsappSettings.invoiceTemplate,
                reminderTemplate: settings.whatsappSettings.reminderTemplate,
                publicLinkExpiryDays:
                  settings.whatsappSettings.publicLinkExpiryDays,
              },
            }
          : {}),
      }
    : null;

  const initialUsers: UserDTO[] = rawUsers.map((u) => ({
    _id: u._id.toString(),
    username: u.username,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#243447] sm:text-2xl">
          {canManageUsers || canViewSettings
            ? "Settings & Administration"
            : "Account Security"}
        </h1>
        <p className="text-sm text-[#718096]">
          {canManageUsers || canViewSettings
            ? "Manage business identity, GST categories, shirt size sets, system preferences, staff access, and authorized backups."
            : "Manage your personal login password and review your assigned ERP permissions."}
        </p>
      </div>
      <SettingsClient
        currentUserRole={actor.role}
        currentUserId={actor.id}
        initialSettings={initialSettings}
        initialUsers={initialUsers}
        initialDataSummary={initialDataSummary}
      />
    </div>
  );
}
