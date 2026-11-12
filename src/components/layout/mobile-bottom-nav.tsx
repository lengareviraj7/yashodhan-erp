"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavItemConfig } from "@/lib/navigation";
import { NavIcon } from "@/components/layout/nav-icons";

interface MobileBottomNavProps {
  navItems: NavItemConfig[];
  onOpenDrawer: () => void;
}

const PREFERRED_MOBILE_TABS = [
  "/dashboard",
  "/products",
  "/inventory",
  "/billing",
] as const;

export function MobileBottomNav({
  navItems,
  onOpenDrawer,
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const quickTabs = PREFERRED_MOBILE_TABS.map((href) =>
    navItems.find((item) => item.href === href)
  ).filter((item): item is NavItemConfig => Boolean(item));

  const fallbackTabs =
    quickTabs.length >= 4
      ? quickTabs.slice(0, 4)
      : [
          ...quickTabs,
          ...navItems.filter(
            (n) => !quickTabs.some((q) => q.href === n.href)
          ),
        ].slice(0, 4);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#E4ECF2] bg-white/95 pb-safe backdrop-blur-xs lg:hidden"
    >
      <div className="grid grid-cols-5">
        {fallbackTabs.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium transition-colors",
                active ? "text-[#1B679D]" : "text-[#718096] hover:text-[#243447]"
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                  active ? "bg-[#EAF5FC] text-[#2787C9]" : "text-current"
                )}
              >
                <NavIcon iconKey={item.id} className="h-4 w-4" />
              </span>
              <span className="max-w-full truncate leading-tight">
                {item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open full navigation menu"
          className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium text-[#718096] transition-colors hover:text-[#243447]"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full">
            <Menu className="h-4 w-4" />
          </span>
          <span className="leading-tight">More</span>
        </button>
      </div>
    </nav>
  );
}
