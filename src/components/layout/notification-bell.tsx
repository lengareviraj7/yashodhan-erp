"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import type { ErpNotificationItem } from "@/app/api/notifications/route";
import { cn } from "@/lib/utils";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ErpNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.notifications) ? data.notifications : []);
      }
    } catch {
      // Ignore transient offline error
    } finally {
      setLoadedOnce(true);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/notifications", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active) {
          setItems(Array.isArray(data.notifications) ? data.notifications : []);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          setLoadedOnce(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const count = items.length;
  const hasDanger = items.some((n) => n.severity === "danger");

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) loadNotifications();
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={
            count > 0 ? `Notifications (${count} alerts)` : "Notifications"
          }
          className="relative flex h-11 w-11 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-lg border border-[#E4ECF2] bg-white text-[#243447] transition-colors hover:border-[#69B6E6] hover:bg-[#EAF5FC] hover:text-[#1B679D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2787C9]/35"
        >
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span
              className={cn(
                "absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-white",
                hasDanger ? "bg-[#D9534F]" : "bg-[#D99B32]"
              )}
            />
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-[calc(100vw-1.5rem)] max-w-sm p-0"
      >
        <div className="flex items-center justify-between px-3.5 py-2.5">
          <DropdownMenuLabel className="p-0 text-xs font-semibold uppercase tracking-wider text-[#243447]">
            Alerts &amp; Notices
          </DropdownMenuLabel>
          <div className="flex items-center gap-2">
            {count > 0 && (
              <Badge variant={hasDanger ? "danger" : "warning"}>
                {count} active
              </Badge>
            )}
            <button
              type="button"
              onClick={loadNotifications}
              disabled={loading}
              aria-label="Refresh notifications"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#718096] hover:bg-[#EAF5FC] hover:text-[#2787C9]"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loading && "animate-spin")}
              />
            </button>
          </div>
        </div>
        <DropdownMenuSeparator className="m-0" />

        <div className="vf-scroll max-h-80 divide-y divide-[#E4ECF2]/70 overflow-y-auto">
          {!loadedOnce && loading ? (
            <div className="px-4 py-6 text-center text-xs text-[#718096]">
              Checking live stock and security alerts...
            </div>
          ) : count === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ECF8F3] text-[#229B70]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#243447]">All clear</p>
              <p className="text-xs text-[#718096]">
                No low-stock thresholds or security alerts triggered.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-[#F7FAFC]"
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                    item.severity === "danger" &&
                      "bg-[#FDEEEE] text-[#D9534F]",
                    item.severity === "warning" &&
                      "bg-[#FDF6E8] text-[#D99B32]",
                    item.severity === "info" && "bg-[#EAF5FC] text-[#2787C9]"
                  )}
                >
                  {item.severity === "danger" ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : item.severity === "warning" ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Info className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[#243447]">
                    {item.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-[#718096]">
                    {item.description}
                  </p>
                  <p className="mt-1 text-xs text-[#718096]/80">
                    {formatDateTime(item.timestamp)}
                  </p>
                </div>
              </Link>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
