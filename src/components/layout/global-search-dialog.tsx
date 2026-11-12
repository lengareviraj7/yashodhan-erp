"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, Loader2, FolderOpen } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useDebounce } from "@/hooks/use-debounce";
import type { NavItemConfig } from "@/lib/navigation";
import type { GlobalSearchResultItem } from "@/app/api/search/route";
import { NavIcon } from "@/components/layout/nav-icons";

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: NavItemConfig[];
}

export function GlobalSearchDialog({
  open,
  onOpenChange,
  navItems,
}: GlobalSearchDialogProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query.trim(), 220);
  const [searchResultState, setSearchResultState] = useState<{
    query: string;
    items: GlobalSearchResultItem[];
  }>({ query: "", items: [] });

  const matchingModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navItems.slice(0, 6);
    return navItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [navItems, query]);

  useEffect(() => {
    if (!open || debouncedQuery.length < 2) {
      return;
    }

    const controller = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(debouncedQuery)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted) {
          setSearchResultState({
            query: debouncedQuery,
            items: Array.isArray(data.results) ? data.results : [],
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSearchResultState({ query: debouncedQuery, items: [] });
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, open]);

  const isLoading =
    open &&
    debouncedQuery.length >= 2 &&
    searchResultState.query !== debouncedQuery;
  const records =
    debouncedQuery.length >= 2 && searchResultState.query === debouncedQuery
      ? searchResultState.items
      : [];

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setQuery("");
      setSearchResultState({ query: "", items: [] });
    }
    onOpenChange(nextOpen);
  }

  function navigateTo(href: string) {
    handleOpenChange(false);
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden">
        <DialogHeader className="border-b border-[#E4ECF2] px-4 py-3.5 pr-14 mb-0">
          <DialogTitle className="text-base">Quick Search</DialogTitle>
          <DialogDescription className="text-xs">
            Jump to modules or search permitted products, SKUs, suppliers, and
            accounts.
          </DialogDescription>
        </DialogHeader>

        <div className="border-b border-[#E4ECF2] bg-[#F7FAFC] p-3.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type style code, SKU, fabric, retailer, or module..."
              className="pl-10 pr-10"
            />
            {isLoading && (
              <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#2787C9]" />
            )}
          </div>
        </div>

        <div className="vf-scroll max-h-[55dvh] space-y-4 overflow-y-auto p-3">
          {matchingModules.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-xs font-semibold uppercase tracking-wider text-[#718096]">
                {query.trim() ? "Matching Modules" : "Quick Modules"}
              </p>
              <div className="space-y-1">
                {matchingModules.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => navigateTo(item.href)}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#EAF5FC]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#69B6E6]/35 bg-[#EAF5FC] text-[#2787C9]">
                        <NavIcon iconKey={item.id} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#243447]">
                          {item.label}
                        </p>
                        <p className="truncate text-xs text-[#718096]">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#718096]" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {debouncedQuery.length >= 2 && (
            <div>
              <p className="mb-1.5 px-2 text-xs font-semibold uppercase tracking-wider text-[#718096]">
                Live Database Records
              </p>
              {!isLoading && records.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-4 text-xs text-[#718096]">
                  <FolderOpen className="h-4 w-4 shrink-0 text-[#718096]" />
                  <span>
                    No database records matched &ldquo;{debouncedQuery}&rdquo;.
                  </span>
                </div>
              ) : (
                <div className="space-y-1">
                  {records.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => navigateTo(rec.href)}
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#EAF5FC]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-[#243447]">
                            {rec.title}
                          </p>
                          {rec.badge && (
                            <Badge variant="default">{rec.badge}</Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#718096]">
                          {rec.subtitle}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-[#718096]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
