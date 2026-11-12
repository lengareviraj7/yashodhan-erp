import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { ProductVariant } from "@/models/ProductVariant";
import { RawMaterial } from "@/models/RawMaterial";
import { JobWorkOrder } from "@/models/JobWorkOrder";
import { AuditLog } from "@/models/AuditLog";

export interface ErpNotificationItem {
  id: string;
  severity: "danger" | "warning" | "info";
  title: string;
  description: string;
  href: string;
  timestamp: string;
}

export async function GET() {
  try {
    const actor = await requireAuth();
    await dbConnect();

    const notifications: ErpNotificationItem[] = [];
    const tasks: Array<Promise<void>> = [];

    if (
      hasPermission(actor.role, "inventory:view") ||
      hasPermission(actor.role, "products:view")
    ) {
      tasks.push(
        (async () => {
          const lowVariants = await ProductVariant.find({
            isDeleted: false,
            isActive: true,
            $expr: { $lte: ["$currentStock", "$minStockLevel"] },
          })
            .select("sku color size currentStock minStockLevel updatedAt")
            .sort({ currentStock: 1 })
            .limit(5)
            .lean();

          for (const v of lowVariants) {
            const isOut = v.currentStock === 0;
            notifications.push({
              id: `var-low-${v._id.toString()}`,
              severity: isOut ? "danger" : "warning",
              title: isOut
                ? `Out of Stock: ${v.sku}`
                : `Low Finished Stock: ${v.sku}`,
              description: `${v.color} (${v.size}) — ${v.currentStock} pcs left (min ${v.minStockLevel})`,
              href: "/inventory?tab=low-stock",
              timestamp: v.updatedAt.toISOString(),
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "rawMaterials:view")) {
      tasks.push(
        (async () => {
          const lowMaterials = await RawMaterial.find({
            isDeleted: false,
            isActive: true,
            $expr: { $lte: ["$currentStock", "$reorderLevel"] },
          })
            .select("code name currentStock reorderLevel unit updatedAt")
            .sort({ currentStock: 1 })
            .limit(5)
            .lean();

          for (const m of lowMaterials) {
            const isOut = m.currentStock === 0;
            notifications.push({
              id: `mat-low-${m._id.toString()}`,
              severity: isOut ? "danger" : "warning",
              title: isOut
                ? `Material Depleted: ${m.code}`
                : `Reorder Material: ${m.name}`,
              description: `${m.currentStock} ${m.unit} left (reorder at ${m.reorderLevel} ${m.unit})`,
              href: `/raw-materials/${m._id.toString()}`,
              timestamp: m.updatedAt.toISOString(),
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "jobWork:view")) {
      tasks.push(
        (async () => {
          const now = new Date();
          const overdueOrders = await JobWorkOrder.find({
            status: { $in: ["ISSUED", "IN_PROGRESS", "PARTIAL_RECEIVED"] },
            expectedReturnDate: { $lt: now },
          })
            .select(
              "challanNumber jobWorkerName productName totalReceivedPieces totalPlannedPieces expectedReturnDate"
            )
            .sort({ expectedReturnDate: 1 })
            .limit(4)
            .lean();

          for (const ord of overdueOrders) {
            notifications.push({
              id: `jw-due-${ord._id.toString()}`,
              severity: "warning",
              title: `Overdue Job Batch: ${ord.challanNumber}`,
              description: `${ord.jobWorkerName} • ${ord.productName} (${ord.totalReceivedPieces}/${ord.totalPlannedPieces} pcs received)`,
              href: `/job-work/${ord._id.toString()}`,
              timestamp: (ord.expectedReturnDate ?? now).toISOString(),
            });
          }
        })()
      );
    }

    if (hasPermission(actor.role, "audit:view")) {
      tasks.push(
        (async () => {
          const securityLogs = await AuditLog.find({
            action: {
              $in: ["ACCOUNT_LOCKED", "LOGIN_RATE_LIMITED", "PASSWORD_CHANGED"],
            },
          })
            .select("action summary createdAt")
            .sort({ createdAt: -1 })
            .limit(3)
            .lean();

          for (const log of securityLogs) {
            notifications.push({
              id: `sec-${log._id.toString()}`,
              severity:
                log.action === "ACCOUNT_LOCKED" ||
                log.action === "LOGIN_RATE_LIMITED"
                  ? "danger"
                  : "info",
              title: log.action.replaceAll("_", " "),
              description: log.summary,
              href: "/audit-logs",
              timestamp: log.createdAt.toISOString(),
            });
          }
        })()
      );
    }

    await Promise.all(tasks);

    notifications.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return NextResponse.json(
      {
        notifications: notifications.slice(0, 10),
        unreadCount: notifications.length,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
