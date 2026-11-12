"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { getPermittedNavItems, resolveRouteMeta } from "@/lib/navigation";
import type { UserRole } from "@/types/next-auth";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { TopHeader } from "@/components/layout/top-header";
import { MobileDrawer } from "@/components/layout/mobile-drawer";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { GlobalSearchDialog } from "@/components/layout/global-search-dialog";

interface ErpShellProps {
  user: {
    id: string;
    username: string;
    name: string;
    role: UserRole;
  };
  companyName: string;
  children: React.ReactNode;
}

export function ErpShell({ user, companyName, children }: ErpShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const navItems = useMemo(() => getPermittedNavItems(user.role), [user.role]);
  const routeMeta = useMemo(
    () => resolveRouteMeta(pathname, user.role),
    [pathname, user.role]
  );

  // Cmd/Ctrl + K quick search shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleLogout = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Fall back to Auth.js client cookie cleanup
    }
    await signOut({ callbackUrl: "/login?reason=logged_out" });
  }, [signingOut]);

  return (
    <div
      id="vf-erp-shell"
      className="min-h-dvh overflow-x-clip bg-[#F7FAFC] text-[#243447] print:min-h-0 print:bg-white print:overflow-visible"
    >
      <AppSidebar
        companyName={companyName}
        user={user}
        navItems={navItems}
        onLogout={handleLogout}
        signingOut={signingOut}
      />

      <div className="flex min-h-dvh min-w-0 flex-col lg:pl-64 print:min-h-0 print:pl-0 print:block">
        <TopHeader
          pageTitle={routeMeta.title}
          pageSubtitle={routeMeta.subtitle}
          user={user}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          onLogout={handleLogout}
          signingOut={signingOut}
        />

        <main className="min-w-0 flex-1 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-8 print:pb-0 print:flex-none">
          <div className="mx-auto w-full min-w-0 max-w-7xl px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 print:max-w-none print:p-0">
            {children}
          </div>
        </main>
      </div>

      <MobileDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        companyName={companyName}
        user={user}
        navItems={navItems}
        onLogout={handleLogout}
        signingOut={signingOut}
      />

      <MobileBottomNav
        navItems={navItems}
        onOpenDrawer={() => setMobileMenuOpen(true)}
      />

      <GlobalSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        navItems={navItems}
      />
    </div>
  );
}
