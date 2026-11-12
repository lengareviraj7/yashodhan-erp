import { pingDatabase } from "@/lib/db";
import type { HealthCheckResult } from "@/types/erp";

export async function getSystemHealth(): Promise<HealthCheckResult> {
  const database = await pingDatabase();
  return {
    ok: database.configured && database.connected,
    service: "VastraFlow ERP",
    database,
    timestamp: new Date().toISOString(),
  };
}
