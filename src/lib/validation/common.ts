import { z } from "zod";
import type { UserRole } from "@/types/next-auth";

export const USER_ROLES: [UserRole, ...UserRole[]] = [
  "ADMIN",
  "STAFF",
  "MANAGER",
  "BILLING",
  "ACCOUNTANT",
];

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid record ID format");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(120).optional(),
});

export const dateRangeQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
});

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseDateRangeFilter(
  from?: string | null,
  to?: string | null
): { $gte?: Date; $lte?: Date } | undefined {
  const range: { $gte?: Date; $lte?: Date } = {};
  if (from && from.trim()) {
    const cleanFrom = from.trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(cleanFrom)
      ? new Date(`${cleanFrom}T00:00:00.000Z`)
      : new Date(cleanFrom);
    if (!Number.isNaN(d.getTime())) {
      range.$gte = d;
    }
  }
  if (to && to.trim()) {
    const cleanTo = to.trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(cleanTo)
      ? new Date(`${cleanTo}T23:59:59.999Z`)
      : new Date(cleanTo);
    if (!Number.isNaN(d.getTime())) {
      range.$lte = d;
    }
  }
  return range.$gte || range.$lte ? range : undefined;
}
