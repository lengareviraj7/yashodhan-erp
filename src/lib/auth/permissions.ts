import type { UserRole } from "@/types/next-auth";

export type Permission =
  | "dashboard:view"
  | "products:view"
  | "products:manage"
  | "products:cost"
  | "sizeSets:view"
  | "sizeSets:manage"
  | "inventory:view"
  | "inventory:adjust"
  | "rawMaterials:view"
  | "rawMaterials:manage"
  | "purchases:view"
  | "purchases:create"
  | "jobWork:view"
  | "jobWork:manage"
  | "suppliers:view"
  | "suppliers:manage"
  | "customers:view"
  | "customers:manage"
  | "billing:view"
  | "billing:create"
  | "payments:record"
  | "outstanding:view"
  | "financial:modify"
  | "expenses:view"
  | "expenses:manage"
  | "reports:view"
  | "reports:profit"
  | "audit:view"
  | "settings:view"
  | "settings:edit"
  | "setup:manage"
  | "users:manage";

const ADMIN_PERMISSIONS: readonly Permission[] = [
  "dashboard:view",
  "products:view",
  "products:manage",
  "products:cost",
  "sizeSets:view",
  "sizeSets:manage",
  "inventory:view",
  "inventory:adjust",
  "rawMaterials:view",
  "rawMaterials:manage",
  "purchases:view",
  "purchases:create",
  "jobWork:view",
  "jobWork:manage",
  "suppliers:view",
  "suppliers:manage",
  "customers:view",
  "customers:manage",
  "billing:view",
  "billing:create",
  "payments:record",
  "outstanding:view",
  "financial:modify",
  "expenses:view",
  "expenses:manage",
  "reports:view",
  "reports:profit",
  "audit:view",
  "settings:view",
  "settings:edit",
  "setup:manage",
  "users:manage",
];

// Counter / Operations Staff:
// - Can create invoices, view permitted customer info, record approved payments, view stock.
// - NO access to purchase costs/margins, profit reports, supplier accounts, raw-material costs,
//   user administration, shop settings updates, or modifying historical financial transactions.
const STAFF_PERMISSIONS: readonly Permission[] = [
  "dashboard:view",
  "products:view",
  "sizeSets:view",
  "inventory:view",
  "customers:view",
  "billing:view",
  "billing:create",
  "payments:record",
  "outstanding:view",
];

const MANAGER_PERMISSIONS: readonly Permission[] = [
  "dashboard:view",
  "products:view",
  "products:manage",
  "products:cost",
  "sizeSets:view",
  "sizeSets:manage",
  "inventory:view",
  "inventory:adjust",
  "rawMaterials:view",
  "rawMaterials:manage",
  "purchases:view",
  "purchases:create",
  "jobWork:view",
  "jobWork:manage",
  "suppliers:view",
  "suppliers:manage",
  "customers:view",
  "customers:manage",
  "billing:view",
  "billing:create",
  "payments:record",
  "outstanding:view",
  "expenses:view",
  "reports:view",
  "audit:view",
  "settings:view",
];

const ACCOUNTANT_PERMISSIONS: readonly Permission[] = [
  "dashboard:view",
  "products:view",
  "products:cost",
  "sizeSets:view",
  "inventory:view",
  "rawMaterials:view",
  "purchases:view",
  "purchases:create",
  "jobWork:view",
  "suppliers:view",
  "suppliers:manage",
  "customers:view",
  "customers:manage",
  "billing:view",
  "payments:record",
  "outstanding:view",
  "expenses:view",
  "expenses:manage",
  "reports:view",
  "reports:profit",
  "audit:view",
  "settings:view",
];

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  ADMIN: new Set(ADMIN_PERMISSIONS),
  STAFF: new Set(STAFF_PERMISSIONS),
  MANAGER: new Set(MANAGER_PERMISSIONS),
  BILLING: new Set(STAFF_PERMISSIONS),
  ACCOUNTANT: new Set(ACCOUNTANT_PERMISSIONS),
};

export function hasPermission(
  role: UserRole | string | undefined,
  permission: Permission
): boolean {
  if (!role || !(role in ROLE_PERMISSIONS)) return false;
  return ROLE_PERMISSIONS[role as UserRole].has(permission);
}

export function hasAnyPermission(
  role: UserRole | string | undefined,
  permissions: readonly Permission[]
): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case "ADMIN":
      return "Administrator";
    case "STAFF":
      return "Staff";
    case "MANAGER":
      return "Operations Manager";
    case "BILLING":
      return "Billing Staff";
    case "ACCOUNTANT":
      return "Accountant";
  }
}
