"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { getRoleLabel } from "@/lib/auth/permissions";
import { NAV_GROUPS, type NavItemConfig } from "@/lib/navigation";
import type { UserRole } from "@/types/next-auth";
import { BrandLogo } from "@/components/layout/brand-logo";
import { NavIcon } from "@/components/layout/nav-icons";

interface AppSidebarProps {
  companyName: string;
  user: {
    name: string;
    username: string;
    role: UserRole;
  };
  navItems: NavItemConfig[];
  onLogout: () => void;
  signingOut: boolean;
}

export function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppSidebar({
  companyName,
  user,
  navItems,
  onLogout,
  signingOut,
}: AppSidebarProps) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#E4ECF2] bg-white lg:flex">
      <div className="flex h-16 shrink-0 items-center border-b border-[#E4ECF2] px-4">
        <Link
          href="/dashboard"
          className="flex min-w-0 flex-1 items-center rounded-lg p-1 transition-colors hover:bg-[#F7FAFC]"
        >
          <BrandLogo subtitle={companyName} size="md" />
        </Link>
      </div>

      <nav
        aria-label="Primary navigation"
        className="vf-scroll flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {NAV_GROUPS.map((group) => {
          const items = navItems.filter((item) => item.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <p className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wider text-[#718096]">
                {group}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex min-h-10 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "border-[#69B6E6]/45 bg-[#EAF5FC] text-[#1B679D]"
                          : "border-transparent text-[#243447]/80 hover:bg-[#F7FAFC] hover:text-[#243447]"
                      )}
                    >
                      <NavIcon
                        iconKey={item.id}
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-[#2787C9]" : "text-[#718096]"
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[#E4ECF2] p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF5FC] border border-[#69B6E6]/40 text-xs font-bold text-[#1B679D]">
              {getUserInitials(user.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#243447]">
                {user.name}
              </p>
              <p className="truncate text-xs text-[#718096]">
                {getRoleLabel(user.role)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            disabled={signingOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#718096] transition-colors hover:bg-[#FDEEEE] hover:text-[#D9534F] disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
