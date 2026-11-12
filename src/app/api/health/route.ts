import { NextResponse } from "next/server";
import { getSystemHealth } from "@/services/health.service";

export async function GET() {
  const health = await getSystemHealth();
  return NextResponse.json(health, {
    status: health.ok ? 200 : 503,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
