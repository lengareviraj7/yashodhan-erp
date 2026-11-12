import { redirect } from "next/navigation";
import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { getShopSettings } from "@/models/ShopSettings";
import { User } from "@/models/User";
import { AuditLog } from "@/models/AuditLog";
import { ProductStyle } from "@/models/ProductStyle";
import { RawMaterial } from "@/models/RawMaterial";
import { Customer } from "@/models/Customer";
import { Supplier } from "@/models/Supplier";
import { getOperationalDashboardSnapshot } from "@/services/dashboard.service";
import { DashboardOverview } from "@/components/dashboard/dashboard-overview";

export const dynamic = "force-dynamic";

export default async function DashboardPage(props: {
  searchParams: Promise<{ range?: string }>;
}) {
  const actor = await requirePagePermission("dashboard:view");
  const sp = await props.searchParams;
  await dbConnect();

  const canManageUsers = hasPermission(actor.role, "users:manage");
  const canViewAudit = hasPermission(actor.role, "audit:view");
  const canManageSetup = hasPermission(actor.role, "setup:manage");

  const [
    settings,
    snapshot,
    activeUsersCount,
    totalAuditCount,
    recentLogs,
    freshWorkspaceCounts,
  ] = await Promise.all([
    getShopSettings(),
    getOperationalDashboardSnapshot({
      role: actor.role,
      preset: sp.range ?? "THIS_MONTH",
    }),
    canManageUsers
      ? User.countDocuments({ isActive: true, isDeleted: false })
      : Promise.resolve(null),
    canViewAudit ? AuditLog.countDocuments() : Promise.resolve(null),
    canViewAudit
      ? AuditLog.find().sort({ createdAt: -1 }).limit(6).lean()
      : Promise.resolve([]),
    canManageSetup
      ? Promise.all([
          ProductStyle.countDocuments({ isDeleted: false }),
          RawMaterial.countDocuments({ isDeleted: false }),
          Customer.countDocuments({ isDeleted: false }),
          Supplier.countDocuments({ isDeleted: false }),
        ])
      : Promise.resolve(null),
  ]);

  if (canManageSetup && !settings.onboardingCompleted && !settings.onboardingDismissedAt) {
    const [pCount, rmCount, cCount, sCount] = freshWorkspaceCounts ?? [0, 0, 0, 0];
    if (pCount === 0 && rmCount === 0 && cCount === 0 && sCount === 0) {
      redirect("/setup?onboarding=1");
    }
  }

  return (
    <DashboardOverview
      actorName={actor.name}
      actorRole={actor.role}
      companyName={settings.companyName}
      invoicePrefix={settings.invoicePrefix}
      defaultSizes={settings.defaultSizes}
      showSetupBanner={canManageSetup && !settings.onboardingCompleted}
      snapshot={snapshot}
      activeUsersCount={activeUsersCount}
      totalAuditCount={totalAuditCount}
      recentLogs={recentLogs.map((l) => ({
        _id: l._id.toString(),
        action: l.action,
        summary: l.summary,
        actorName: l.actorName,
        actorUsername: l.actorUsername,
        entityType: l.entityType,
        createdAt: l.createdAt.toISOString(),
      }))}
    />
  );
}
