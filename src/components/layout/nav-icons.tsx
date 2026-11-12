import React from "react";
import {
  LayoutDashboard,
  Shirt,
  Ruler,
  Boxes,
  Layers,
  Factory,
  ShoppingCart,
  Store,
  ReceiptText,
  Clock,
  Truck,
  Wallet,
  BarChart3,
  ShieldCheck,
  UploadCloud,
  Settings,
} from "lucide-react";
import type { NavIconKey } from "@/lib/navigation";

const ICON_MAP: Record<NavIconKey, React.ComponentType<{ className?: string }>> =
  {
    dashboard: LayoutDashboard,
    products: Shirt,
    sizeSets: Ruler,
    inventory: Boxes,
    rawMaterials: Layers,
    jobWork: Factory,
    purchases: ShoppingCart,
    customers: Store,
    billing: ReceiptText,
    outstanding: Clock,
    suppliers: Truck,
    expenses: Wallet,
    reports: BarChart3,
    auditLogs: ShieldCheck,
    setup: UploadCloud,
    settings: Settings,
  };

export function NavIcon({
  iconKey,
  className,
}: {
  iconKey: NavIconKey;
  className?: string;
}) {
  const IconComponent = ICON_MAP[iconKey] ?? LayoutDashboard;
  return <IconComponent className={className} />;
}
