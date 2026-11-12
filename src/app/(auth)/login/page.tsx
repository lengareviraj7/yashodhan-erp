import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getOptionalVerifiedPageUser } from "@/lib/auth-guards";
import { LoginClient } from "@/components/auth/login-client";

export const dynamic = "force-dynamic";

function sanitizeCallbackUrl(raw?: string): string {
  if (!raw) return "/dashboard";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed === "/login" ||
    trimmed.startsWith("/api/")
  ) {
    return "/dashboard";
  }
  return trimmed;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; callbackUrl?: string }>;
}) {
  const params = await searchParams;
  const safeCallbackUrl = sanitizeCallbackUrl(params.callbackUrl);

  const verifiedActor = await getOptionalVerifiedPageUser();
  if (verifiedActor) {
    redirect(safeCallbackUrl);
  }

  const cookieStore = await cookies();
  const hasStaleSessionCookie =
    cookieStore.has("authjs.session-token") ||
    cookieStore.has("__Secure-authjs.session-token");

  return (
    <LoginClient
      initialReason={params.reason}
      callbackUrl={safeCallbackUrl}
      hasStaleSessionCookie={hasStaleSessionCookie}
    />
  );
}
