import type { UserRole } from "@/types/next-auth";

export type PaymentMode = "CASH" | "UPI" | "BANK_TRANSFER" | "CREDIT" | "CHEQUE";

export interface AuthenticatedUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface ApiSuccessResponse<T> {
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  error: string;
  details?: unknown;
}

export interface HealthCheckResult {
  ok: boolean;
  service: string;
  database: {
    configured: boolean;
    connected: boolean;
    latencyMs?: number;
  };
  timestamp: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
