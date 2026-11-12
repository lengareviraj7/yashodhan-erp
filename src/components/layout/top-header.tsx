"use client";

import React from "react";
import Link from "next/link";
import { Menu, Search, ChevronDown, Settings, ShieldCheck, LogOut } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { getRoleLabel, hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";
import { NotificationBell } from "@/components/layout/notification-bell";
import { getUserInitials } from "@/components/layout/app-sidebar";

interface TopHeaderProps {
  pageTitle: string;
  pageSubtitle: string;
  user: {
    name: string;
    username: string;
    role: UserRole;
  };
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  signingOut: boolean;
}

export function TopHeader({
  pageTitle,
  pageSubtitle,
  user,
  onOpenMobileMenu,
  onOpenSearch,
  onLogout,
  signingOut,
}: TopHeaderProps) {
  const canViewAudit = hasPermission(user.role, "audit:view");

  return (
    <header className="no-print sticky top-0 z-20 pt-safe border-b border-[#E4ECF2] bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-14 sm:min-h-16 max-w-7xl items-center justify-between gap-2.5 px-3.5 sm:px-6 lg:px-8">
        {/* Left: Mobile Drawer Button + Current Page Title */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E4ECF2] bg-white text-[#243447] transition-colors hover:border-[#69B6E6] hover:bg-[#EAF5FC] hover:text-[#1B679D] lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold tracking-tight text-[#243447] sm:text-lg">
              {pageTitle}
            </h2>
            <p className="hidden truncate text-xs text-[#718096] sm:block">
              {pageSubtitle}
            </p>
          </div>
        </div>

        {/* Right: Search + Notifications + User Profile Menu */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Desktop / Tablet Search Bar Trigger */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden sm:flex h-10 w-56 md:w-64 lg:w-72 cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 text-sm text-[#718096] transition-colors hover:border-[#69B6E6] hover:bg-white"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <Search className="h-4 w-4 shrink-0 text-[#718096]" />
              <span className="truncate">Search modules, SKUs...</span>
            </span>
            <kbd className="hidden md:inline-flex items-center rounded border border-[#E4ECF2] bg-white px-1.5 py-0.5 font-mono text-xs text-[#718096]">
              ⌘K
            </kbd>
          </button>

          {/* Mobile Search Icon Button (44px touch target) */}
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search ERP"
            className="flex h-11 w-11 sm:hidden cursor-pointer items-center justify-center rounded-lg border border-[#E4ECF2] bg-white text-[#243447] transition-colors hover:border-[#69B6E6] hover:bg-[#EAF5FC]"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Real-time MongoDB Alerts */}
          <NotificationBell />

          {/* User Profile & Logout Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Open profile menu"
                className="flex h-11 sm:h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#E4ECF2] bg-white px-2 sm:px-2.5 text-left transition-colors hover:border-[#69B6E6] hover:bg-[#F7FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2787C9]/35"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2787C9] text-xs font-semibold text-white">
                  {getUserInitials(user.name)}
                </div>
                <div className="hidden min-w-0 md:block">
                  <p className="max-w-[110px] truncate text-xs font-semibold text-[#243447]">
                    {user.name}
                  </p>
                  <p className="text-xs leading-tight text-[#718096]">
                    {user.role}
                  </p>
                </div>
                <ChevronDown className="hidden h-3.5 w-3.5 text-[#718096] sm:block" />
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="px-3 py-2.5">
                <div className="space-y-1">
                  <p className="truncate text-sm font-semibold text-[#243447]">
                    {user.name}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-normal text-[#718096]">
                      @{user.username}
                    </span>
                    <Badge variant="default">{getRoleLabel(user.role)}</Badge>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings className="h-4 w-4 text-[#2787C9]" />
                  <span>Settings &amp; Security</span>
                </Link>
              </DropdownMenuItem>

              {canViewAudit && (
                <DropdownMenuItem asChild>
                  <Link href="/audit-logs">
                    <ShieldCheck className="h-4 w-4 text-[#2787C9]" />
                    <span>Audit Trail</span>
                  </Link>
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onLogout}
                disabled={signingOut}
                className="text-[#D9534F] focus:bg-[#FDEEEE] focus:text-[#A93532]"
              >
                <LogOut className="h-4 w-4" />
                <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
