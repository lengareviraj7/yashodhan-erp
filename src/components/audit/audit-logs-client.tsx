"use client";

import React, { useState } from "react";
import { Search, ShieldCheck, RefreshCw, Clock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ResponsiveDataView,
  type DataColumn,
} from "@/components/shared/responsive-data-view";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/format";

export interface AuditLogDTO {
  _id: string;
  actorUsername: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityLabel?: string;
  summary: string;
  createdAt: string;
}

export function AuditLogsClient({
  initialLogs,
}: {
  initialLogs: AuditLogDTO[];
}) {
  const [logs, setLogs] = useState<AuditLogDTO[]>(initialLogs);
  const [search, setSearch] = useState("");
  const [entityType, setEntityType] = useState("ALL");
  const [loading, setLoading] = useState(false);

  async function fetchLogs(nextSearch = search, nextEntity = entityType) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (nextSearch.trim()) params.set("search", nextSearch.trim());
      if (nextEntity !== "ALL") params.set("entityType", nextEntity);
      params.set("limit", "100");
      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs);
      }
    } finally {
      setLoading(false);
    }
  }

  const columns: DataColumn<AuditLogDTO>[] = [
    {
      id: "time",
      header: "Time",
      cellClassName: "whitespace-nowrap text-xs text-[#718096]",
      cell: (log) => formatDateTime(log.createdAt),
    },
    {
      id: "actor",
      header: "Actor",
      cell: (log) => (
        <div>
          <p className="text-sm font-semibold text-[#243447]">{log.actorName}</p>
          <p className="text-xs text-[#718096]">
            @{log.actorUsername} • {log.actorRole}
          </p>
        </div>
      ),
    },
    {
      id: "action",
      header: "Action",
      cell: (log) => <Badge variant="default">{log.action}</Badge>,
    },
    {
      id: "entity",
      header: "Entity",
      cellClassName: "text-xs font-medium text-[#718096]",
      cell: (log) => (
        <span>
          {log.entityType}
          {log.entityLabel ? ` (${log.entityLabel})` : ""}
        </span>
      ),
    },
    {
      id: "summary",
      header: "Summary",
      cellClassName: "text-sm text-[#243447]",
      cell: (log) => log.summary,
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#2787C9]" />
                Audit Trail
              </CardTitle>
              <CardDescription>
                Every authentication event, configuration change, inventory
                movement, and financial posting.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchLogs()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchLogs();
            }}
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
              <Input
                className="pl-10"
                placeholder="Search user, action, or summary..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <NativeSelect
              className="sm:w-48"
              value={entityType}
              onChange={(e) => {
                const val = e.target.value;
                setEntityType(val);
                fetchLogs(search, val);
              }}
            >
              <option value="ALL">All Entities</option>
              <option value="USER">Users &amp; Auth</option>
              <option value="COMPANY_SETTINGS">Settings</option>
              <option value="PRODUCT">Products</option>
              <option value="RAW_MATERIAL">Raw Materials</option>
              <option value="JOB_WORK">Job-Work</option>
              <option value="SALES_INVOICE">Invoices</option>
              <option value="RETAILER">Retailers</option>
              <option value="SUPPLIER">Suppliers</option>
            </NativeSelect>
            <Button type="submit" variant="secondary">
              Filter
            </Button>
          </form>
        </CardHeader>
      </Card>

      <ResponsiveDataView
        data={logs}
        columns={columns}
        keyExtractor={(log) => log._id}
        loading={loading}
        emptyState={
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="No matching audit logs"
            description="Try adjusting your search query or entity filter."
          />
        }
        renderMobileCard={(log) => (
          <Card>
            <CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="default">{log.action}</Badge>
                <span className="inline-flex items-center gap-1 text-xs text-[#718096]">
                  <Clock className="h-3 w-3" />
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
              <p className="text-sm font-medium text-[#243447]">{log.summary}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4ECF2] pt-2 text-xs text-[#718096]">
                <span>
                  {log.actorName} (@{log.actorUsername})
                </span>
                <span>
                  {log.entityType}
                  {log.entityLabel ? ` (${log.entityLabel})` : ""}
                </span>
              </div>
            </CardContent>
          </Card>
        )}
      />
    </div>
  );
}
