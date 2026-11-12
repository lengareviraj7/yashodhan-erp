"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { getRoleLabel } from "@/lib/auth/permissions";
import { NAV_GROUPS, type NavItemConfig } from "@/lib/navigation";
import type { UserRole } from "@/types/next-auth";
import { BrandLogo } from "@/components/layout/brand-logo";
import { NavIcon } from "@/components/layout/nav-icons";
import { getUserInitials } from "@/components/layout/app-sidebar";

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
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

export function MobileDrawer({
  open,
  onClose,
  companyName,
  user,
  navItems,
  onLogout,
  signingOut,
}: MobileDrawerProps) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Navigation"
      className="no-print fixed inset-0 z-50 lg:hidden"
    >
      <div
        className="fixed inset-0 bg-[#243447]/45 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside className="fixed inset-y-0 left-0 flex h-dvh w-80 max-w-[86vw] flex-col bg-white shadow-[0_12px_36px_rgba(36,52,71,0.18)] pt-safe pb-safe">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#E4ECF2] px-4">
          <BrandLogo subtitle={companyName} size="md" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#718096] hover:bg-[#EAF5FC] hover:text-[#243447]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="vf-scroll flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => {
            const items = navItems.filter((item) => item.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group}>
                <p className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  {group}
                </p>
                <div className="space-y-1">
                  {items.map((item) => {
                    const active = isActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onClose}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                          active
                            ? "border-[#69B6E6]/45 bg-[#EAF5FC] text-[#1B679D]"
                            : "border-transparent text-[#243447] hover:bg-[#F7FAFC]"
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

        <div className="shrink-0 border-t border-[#E4ECF2] bg-[#F7FAFC] p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#2787C9] text-xs font-bold text-white">
              {getUserInitials(user.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#243447]">
                {user.name}
              </p>
              <p className="truncate text-xs text-[#718096]">
                @{user.username} • {getRoleLabel(user.role)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            disabled={signingOut}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#D9534F]/30 bg-[#FDEEEE] px-4 py-2.5 text-sm font-medium text-[#A93532] transition-colors hover:bg-[#FADADA] disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            <span>{signingOut ? "Signing Out..." : "Sign Out"}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
