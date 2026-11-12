import React from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export type DomainStatus =
  | "ACTIVE"
  | "INACTIVE"
  | "DISCONTINUED"
  | "ARCHIVED"
  | "PAID"
  | "PARTIAL"
  | "UNPAID"
  | "OVERDUE"
  | "DRAFT"
  | "ISSUED"
  | "COMPLETED"
  | "IN_PROGRESS"
  | "PARTIAL_RECEIVED"
  | "PENDING"
  | "CANCELLED"
  | "LOW_STOCK"
  | "OUT_OF_STOCK"
  | "IN_STOCK"
  | "POSTED"
  | "CORRECTION";

const STATUS_MAP: Record<
  DomainStatus,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  ACTIVE: { label: "Active", variant: "success" },
  INACTIVE: { label: "Inactive", variant: "secondary" },
  DISCONTINUED: { label: "Discontinued", variant: "warning" },
  ARCHIVED: { label: "Archived", variant: "secondary" },
  PAID: { label: "Paid", variant: "success" },
  PARTIAL: { label: "Partial", variant: "warning" },
  UNPAID: { label: "Credit Due", variant: "warning" },
  OVERDUE: { label: "Overdue", variant: "danger" },
  DRAFT: { label: "Draft", variant: "secondary" },
  ISSUED: { label: "Material Issued", variant: "default" },
  COMPLETED: { label: "Completed", variant: "success" },
  IN_PROGRESS: { label: "In Production", variant: "default" },
  PARTIAL_RECEIVED: { label: "Partially Received", variant: "warning" },
  PENDING: { label: "Pending", variant: "warning" },
  CANCELLED: { label: "Cancelled", variant: "danger" },
  LOW_STOCK: { label: "Low Stock", variant: "warning" },
  OUT_OF_STOCK: { label: "Out of Stock", variant: "danger" },
  IN_STOCK: { label: "In Stock", variant: "success" },
  POSTED: { label: "Posted", variant: "success" },
  CORRECTION: { label: "Correction", variant: "warning" },
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: DomainStatus | string;
  label?: string;
  className?: string;
}) {
  const mapped =
    STATUS_MAP[status as DomainStatus] ?? {
      label: status,
      variant: "secondary" as const,
    };

  return (
    <Badge variant={mapped.variant} className={className}>
      {label ?? mapped.label}
    </Badge>
  );
}
