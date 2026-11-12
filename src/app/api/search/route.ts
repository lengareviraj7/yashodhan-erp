import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { escapeRegex } from "@/lib/validation/common";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { RawMaterial } from "@/models/RawMaterial";
import { FabricPurchase } from "@/models/FabricPurchase";
import { Supplier } from "@/models/Supplier";
import { Customer } from "@/models/Customer";
import { SalesInvoice } from "@/models/SalesInvoice";
import { JobWorkOrder } from "@/models/JobWorkOrder";
import { Expense } from "@/models/Expense";
import { formatPaiseINR } from "@/lib/format";
import { getExpenseCategoryLabel } from "@/lib/accounting/constants";

export interface GlobalSearchResultItem {
  id: string;
  category:
    | "PRODUCT"
    | "SKU"
    | "SIZE_SET"
    | "RAW_MATERIAL"
    | "JOB_WORK"
    | "PURCHASE"
    | "SUPPLIER"
    | "CUSTOMER"
    | "INVOICE"
    | "EXPENSE";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAuth();
    const rawQuery = request.nextUrl.searchParams.get("q")?.trim() ?? "";

    if (rawQuery.length < 2) {
      return NextResponse.json(
        { results: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    await dbConnect();
    const regex = new RegExp(escapeRegex(rawQuery.slice(0, 60)), "i");
    const results: GlobalSearchResultItem[] = [];

    const tasks: Array<Promise<void>> = [];

    if (hasPermission(actor.role, "products:view")) {
      tasks.push(
        (async () => {
          const [styles, variants] = await Promise.all([
            ProductStyle.find({
              isDeleted: false,
              $or: [{ name: regex }, { styleCode: regex }, { fabricType: regex }],
            })
              .select("styleCode name category fabricType")
              .limit(4)
              .lean(),
            ProductVariant.find({
              isDeleted: false,
              $or: [{ sku: regex }, { color: regex }],
            })
              .select("sku color size currentStock productStyleId")
              .limit(4)
              .lean(),
          ]);

          for (const s of styles) {
            results.push({
              id: `style-${s._id.toString()}`,
              category: "PRODUCT",
              title: `${s.styleCode} — ${s.name}`,
              subtitle: `${s.category} • ${s.fabricType}`,
              href: hasPermission(actor.role, "inventory:view")
                ? `/inventory/${s._id.toString()}`
                : `/products`,
              badge: "Style",
            });
          }

          for (const v of variants) {
            results.push({
              id: `sku-${v._id.toString()}`,
              category: "SKU",
              title: v.sku,
              subtitle: `${v.color} • Size ${v.size} • ${v.currentStock} pcs in stock`,
              href: hasPermission(actor.role, "inventory:view")
                ? `/inventory/${v.productStyleId.toString()}`
                : `/products`,
              badge: "SKU",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "sizeSets:view")) {
      tasks.push(
        (async () => {
          const sets = await SizeSet.find({
            isDeleted: false,
            $or: [{ setName: regex }, { setCode: regex }, { color: regex }],
          })
            .select("setName setCode color totalShirtsPerSet")
            .limit(4)
            .lean();

          for (const s of sets) {
            results.push({
              id: `set-${s._id.toString()}`,
              category: "SIZE_SET",
              title: `${s.setName}${s.setCode ? ` (${s.setCode})` : ""}`,
              subtitle: `${s.color} • ${s.totalShirtsPerSet} shirts/set`,
              href: `/size-sets`,
              badge: "Size Set",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "rawMaterials:view")) {
      tasks.push(
        (async () => {
          const materials = await RawMaterial.find({
            isDeleted: false,
            $or: [{ name: regex }, { code: regex }, { color: regex }, { fabricType: regex }],
          })
            .select("code name color materialType currentStock unit")
            .limit(4)
            .lean();

          for (const m of materials) {
            results.push({
              id: `mat-${m._id.toString()}`,
              category: "RAW_MATERIAL",
              title: `${m.code} — ${m.name}`,
              subtitle: `${m.color ? `${m.color} • ` : ""}${m.currentStock} ${m.unit}`,
              href: `/raw-materials/${m._id.toString()}`,
              badge: "Material",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "jobWork:view")) {
      tasks.push(
        (async () => {
          const orders = await JobWorkOrder.find({
            $or: [
              { challanNumber: regex },
              { jobWorkerName: regex },
              { productName: regex },
              { styleCode: regex },
              { primaryColor: regex },
            ],
          })
            .select(
              "challanNumber jobWorkerName productName primaryColor totalReceivedPieces totalPlannedPieces status"
            )
            .sort({ createdAt: -1 })
            .limit(4)
            .lean();

          for (const ord of orders) {
            results.push({
              id: `jw-${ord._id.toString()}`,
              category: "JOB_WORK",
              title: `${ord.challanNumber} — ${ord.productName}`,
              subtitle: `${ord.jobWorkerName}${
                ord.primaryColor ? ` • ${ord.primaryColor}` : ""
              } • ${ord.totalReceivedPieces}/${ord.totalPlannedPieces} pcs (${ord.status.replaceAll("_", " ")})`,
              href: `/job-work/${ord._id.toString()}`,
              badge: "Job Work",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "purchases:view")) {
      tasks.push(
        (async () => {
          const purchases = await FabricPurchase.find({
            $or: [
              { purchaseNumber: regex },
              { supplierInvoiceNo: regex },
              { supplierName: regex },
            ],
          })
            .select("purchaseNumber supplierName grandTotalPaise balancePayablePaise")
            .sort({ purchaseDate: -1 })
            .limit(4)
            .lean();

          for (const p of purchases) {
            results.push({
              id: `pur-${p._id.toString()}`,
              category: "PURCHASE",
              title: p.purchaseNumber,
              subtitle: `${p.supplierName} • ${formatPaiseINR(p.grandTotalPaise)}${
                p.balancePayablePaise > 0
                  ? ` (Due ${formatPaiseINR(p.balancePayablePaise)})`
                  : " (Paid)"
              }`,
              href: `/purchases`,
              badge: "Purchase",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "suppliers:view")) {
      tasks.push(
        (async () => {
          const suppliers = await Supplier.find({
            isDeleted: false,
            $or: [{ name: regex }, { city: regex }, { phone: regex }, { gstin: regex }],
          })
            .select("name city partyType outstandingPayablePaise")
            .limit(4)
            .lean();

          for (const sup of suppliers) {
            results.push({
              id: `sup-${sup._id.toString()}`,
              category: "SUPPLIER",
              title: sup.name,
              subtitle: `${sup.partyType.replaceAll("_", " ")} • ${sup.city || "Vendor"}`,
              href: `/suppliers/${sup._id.toString()}`,
              badge: "Supplier",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "customers:view")) {
      tasks.push(
        (async () => {
          const customers = await Customer.find({
            isDeleted: false,
            $or: [
              { shopName: regex },
              { ownerName: regex },
              { customerCode: regex },
              { village: regex },
              { city: regex },
              { district: regex },
              { phone: regex },
            ],
          })
            .select("customerCode shopName ownerName village city")
            .limit(4)
            .lean();

          for (const c of customers) {
            const loc = c.village || c.city;
            results.push({
              id: `cust-${c._id.toString()}`,
              category: "CUSTOMER",
              title: c.shopName,
              subtitle: `${c.customerCode}${c.ownerName ? ` • ${c.ownerName}` : ""}${loc ? ` • ${loc}` : ""}`,
              href: `/customers/${c._id.toString()}`,
              badge: "Customer",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "billing:view")) {
      tasks.push(
        (async () => {
          const invoices = await SalesInvoice.find({
            $or: [{ invoiceNumber: regex }, { customerName: regex }],
          })
            .select("invoiceNumber customerName paymentStatus totalPieces")
            .sort({ invoiceDate: -1 })
            .limit(4)
            .lean();

          for (const inv of invoices) {
            results.push({
              id: `inv-${inv._id.toString()}`,
              category: "INVOICE",
              title: inv.invoiceNumber,
              subtitle: `${inv.customerName} • ${inv.totalPieces} pcs (${inv.paymentStatus})`,
              href: `/billing/${inv._id.toString()}`,
              badge: "Invoice",
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "expenses:view")) {
      tasks.push(
        (async () => {
          const expenses = await Expense.find({
            $or: [
              { expenseNumber: regex },
              { title: regex },
              { paidTo: regex },
              { referenceNo: regex },
              { description: regex },
            ],
          })
            .select("expenseNumber category title amountPaise status")
            .sort({ expenseDate: -1 })
            .limit(4)
            .lean();

          for (const exp of expenses) {
            results.push({
              id: `exp-${exp._id.toString()}`,
              category: "EXPENSE",
              title: `${exp.expenseNumber} — ${exp.title}`,
              subtitle: `${getExpenseCategoryLabel(exp.category)} • ${formatPaiseINR(exp.amountPaise)} (${exp.status})`,
              href: `/expenses`,
              badge: "Expense",
            });
          }
        })()
      );
    }

    await Promise.all(tasks);

    return NextResponse.json(
      { results: results.slice(0, 15) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
