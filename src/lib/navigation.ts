import { hasPermission, type Permission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";

export type NavGroupId =
  | "Core Operations"
  | "Catalog & Production"
  | "Procurement & Finance"
  | "System";

export type NavIconKey =
  | "dashboard"
  | "products"
  | "sizeSets"
  | "inventory"
  | "rawMaterials"
  | "jobWork"
  | "purchases"
  | "customers"
  | "billing"
  | "outstanding"
  | "suppliers"
  | "expenses"
  | "reports"
  | "auditLogs"
  | "setup"
  | "settings";

export interface NavItemConfig {
  id: NavIconKey;
  label: string;
  pageTitle: string;
  subtitle: string;
  href: string;
  group: NavGroupId;
  permission?: Permission;
  keywords: string[];
}

export const NAV_GROUPS: readonly NavGroupId[] = [
  "Core Operations",
  "Catalog & Production",
  "Procurement & Finance",
  "System",
];

export const MAIN_NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    pageTitle: "Dashboard",
    subtitle: "Live operations & business overview",
    href: "/dashboard",
    group: "Core Operations",
    permission: "dashboard:view",
    keywords: ["home", "overview", "summary", "metrics"],
  },
  {
    id: "billing",
    label: "Billing",
    pageTitle: "Billing",
    subtitle: "Wholesale GST invoicing & receipts",
    href: "/billing",
    group: "Core Operations",
    permission: "billing:view",
    keywords: ["invoice", "sales", "bill", "pos", "gst"],
  },
  {
    id: "customers",
    label: "Customers",
    pageTitle: "Customers",
    subtitle: "Retail shop directory & ledgers",
    href: "/customers",
    group: "Core Operations",
    permission: "customers:view",
    keywords: ["retailer", "shop", "party", "buyer", "ledger"],
  },
  {
    id: "outstanding",
    label: "Outstanding",
    pageTitle: "Outstanding",
    subtitle: "Receivables, credit aging & collections",
    href: "/outstanding",
    group: "Core Operations",
    permission: "outstanding:view",
    keywords: ["dues", "receivable", "credit", "payment", "collection"],
  },
  {
    id: "products",
    label: "Products",
    pageTitle: "Products",
    subtitle: "Shirt styles, colors, SKUs & size rates",
    href: "/products",
    group: "Catalog & Production",
    permission: "products:view",
    keywords: ["shirt", "style", "sku", "variant", "catalog"],
  },
  {
    id: "sizeSets",
    label: "Size Sets",
    pageTitle: "Size Sets",
    subtitle: "Predefined wholesale bundle assortments",
    href: "/size-sets",
    group: "Catalog & Production",
    permission: "sizeSets:view",
    keywords: ["bundle", "ratio", "assortment", "sizes", "set"],
  },
  {
    id: "inventory",
    label: "Inventory",
    pageTitle: "Inventory",
    subtitle: "Finished goods stock & movements",
    href: "/inventory",
    group: "Catalog & Production",
    permission: "inventory:view",
    keywords: ["stock", "finished goods", "warehouse", "movement"],
  },
  {
    id: "rawMaterials",
    label: "Raw Materials",
    pageTitle: "Raw Materials",
    subtitle: "Fabric rolls, trims & reorder levels",
    href: "/raw-materials",
    group: "Catalog & Production",
    permission: "rawMaterials:view",
    keywords: ["fabric", "cloth", "buttons", "trims", "meter"],
  },
  {
    id: "jobWork",
    label: "Job Work",
    pageTitle: "Job Work",
    subtitle: "Tailoring challans & production receipts",
    href: "/job-work",
    group: "Catalog & Production",
    permission: "jobWork:view",
    keywords: ["stitching", "challan", "tailor", "production", "karigar"],
  },
  {
    id: "purchases",
    label: "Purchases",
    pageTitle: "Purchases",
    subtitle: "Raw fabric inward bills & GRN",
    href: "/purchases",
    group: "Procurement & Finance",
    permission: "purchases:view",
    keywords: ["fabric purchase", "inward", "grn", "bill"],
  },
  {
    id: "suppliers",
    label: "Suppliers",
    pageTitle: "Suppliers",
    subtitle: "Fabric mills & garment job workers",
    href: "/suppliers",
    group: "Procurement & Finance",
    permission: "suppliers:view",
    keywords: ["vendor", "mill", "jobber", "payable"],
  },
  {
    id: "expenses",
    label: "Expenses",
    pageTitle: "Expenses",
    subtitle: "Operating overheads & P&L tracking",
    href: "/expenses",
    group: "Procurement & Finance",
    permission: "expenses:view",
    keywords: ["overhead", "rent", "salary", "profit", "loss"],
  },
  {
    id: "reports",
    label: "Reports",
    pageTitle: "Reports",
    subtitle: "Sales, inventory, GST & P&L exports",
    href: "/reports",
    group: "Procurement & Finance",
    permission: "reports:view",
    keywords: ["export", "csv", "gst", "analytics", "pnl"],
  },
  {
    id: "auditLogs",
    label: "Audit Logs",
    pageTitle: "Audit Logs",
    subtitle: "Security, inventory & financial trail",
    href: "/audit-logs",
    group: "System",
    permission: "audit:view",
    keywords: ["security", "activity", "history", "compliance"],
  },
  {
    id: "setup",
    label: "Setup & Import",
    pageTitle: "Business Setup & Import",
    subtitle: "Guided onboarding, CSV/Excel import & templates",
    href: "/setup",
    group: "System",
    permission: "setup:manage",
    keywords: [
      "onboarding",
      "setup",
      "import",
      "csv",
      "excel",
      "template",
      "opening",
    ],
  },
  {
    id: "settings",
    label: "Settings",
    pageTitle: "Settings",
    subtitle: "Company profile, defaults & user access",
    href: "/settings",
    group: "System",
    keywords: ["company", "profile", "users", "password", "gstin", "upi"],
  },
];

export function getPermittedNavItems(role: UserRole): NavItemConfig[] {
  return MAIN_NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(role, item.permission)
  );
}

export function resolveRouteMeta(
  pathname: string,
  role: UserRole
): { title: string; subtitle: string; group?: NavGroupId } {
  const match = MAIN_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  if (!match) {
    return {
      title: "VastraFlow ERP",
      subtitle: "Garment manufacturing & wholesale distribution",
    };
  }

  if (
    match.id === "settings" &&
    !hasPermission(role, "settings:view") &&
    !hasPermission(role, "users:manage")
  ) {
    return {
      title: "Settings",
      subtitle: "Personal password & session security",
      group: "System",
    };
  }

  return {
    title: match.pageTitle,
    subtitle: match.subtitle,
    group: match.group,
  };
}
