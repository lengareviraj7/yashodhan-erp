"use client";

import React, { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  Database,
  Building2,
  Phone,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Layers,
  ReceiptText,
  Boxes,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/brand-logo";
import { loginSchema } from "@/lib/validation/auth";
import { bootstrapSchema } from "@/lib/validation/phase1";

interface BootstrapStatus {
  loading: boolean;
  dbConfigured: boolean;
  authConfigured: boolean;
  dbError?: boolean;
  needsBootstrap: boolean;
  bootstrapKeyRequired: boolean;
}

interface LoginClientProps {
  initialReason?: string;
  callbackUrl: string;
  hasStaleSessionCookie: boolean;
}

const REASON_BANNERS: Record<
  string,
  { tone: "info" | "warning"; text: string }
> = {
  logged_out: {
    tone: "info",
    text: "You have been signed out securely and active tokens were invalidated.",
  },
  session_expired: {
    tone: "warning",
    text: "Your session expired or was revoked. Please sign in again.",
  },
  password_changed: {
    tone: "info",
    text: "Your password was updated. Sign in with your new password.",
  },
};

const WORKFLOW_PILLARS = [
  {
    icon: Layers,
    title: "Fabric & Job-Work Tracking",
    detail: "Procure cloth rolls and monitor tailoring challans to stitched receipt.",
  },
  {
    icon: Boxes,
    title: "Size-Set & SKU Stock",
    detail: "Manage garment sizes, color SKUs, and automatic set pricing.",
  },
  {
    icon: ReceiptText,
    title: "Wholesale GST Billing",
    detail: "Issue Cash, UPI, Bank, or Credit bills with real-time stock checks.",
  },
  {
    icon: Store,
    title: "Retailer & Supplier Ledgers",
    detail: "Reconcile payments, credit balances, and vendor accounts.",
  },
];

export function LoginClient({
  initialReason,
  callbackUrl,
  hasStaleSessionCookie,
}: LoginClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState<BootstrapStatus>({
    loading: true,
    dbConfigured: true,
    authConfigured: true,
    needsBootstrap: false,
    bootstrapKeyRequired: false,
  });

  // Sign-in form
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Initial bootstrap form
  const [companyName, setCompanyName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");

  useEffect(() => {
    if (hasStaleSessionCookie) {
      fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    }
  }, [hasStaleSessionCookie]);

  useEffect(() => {
    let active = true;
    fetch("/api/bootstrap", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        setStatus({
          loading: false,
          dbConfigured: Boolean(data.dbConfigured),
          authConfigured: data.authConfigured !== false,
          dbError: Boolean(data.dbError) || !res.ok,
          needsBootstrap: Boolean(data.needsBootstrap),
          bootstrapKeyRequired: Boolean(data.bootstrapKeyRequired),
        });
      })
      .catch(() => {
        if (!active) return;
        setStatus({
          loading: false,
          dbConfigured: false,
          authConfigured: false,
          dbError: true,
          needsBootstrap: false,
          bootstrapKeyRequired: false,
        });
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIsRateLimited(false);

    const parsed = loginSchema.safeParse({
      username,
      password,
      rememberMe,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setError(firstIssue?.message || "Enter a valid username and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await signIn("credentials", {
        username: parsed.data.username,
        password: parsed.data.password,
        rememberMe: parsed.data.rememberMe,
        redirect: false,
      });

      if (!res || res.error) {
        if (res?.code === "too_many_attempts") {
          setIsRateLimited(true);
          setError(
            "Too many failed login attempts. Sign-in is temporarily locked for 15 minutes."
          );
        } else {
          setError("Invalid username or password, or account is inactive.");
        }
        return;
      }

      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("Unable to complete sign-in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const parsed = bootstrapSchema.safeParse({
      companyName,
      ownerName,
      phone,
      name: adminName,
      username: adminUsername,
      password: adminPassword,
      ...(status.bootstrapKeyRequired ? { setupKey } : {}),
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setError(firstIssue?.message || "Please review all required fields.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create initial administrator.");
        return;
      }

      const loginRes = await signIn("credentials", {
        username: parsed.data.username,
        password: parsed.data.password,
        rememberMe: false,
        redirect: false,
      });

      if (!loginRes || loginRes.error) {
        setStatus((prev) => ({ ...prev, needsBootstrap: false }));
        setUsername(parsed.data.username);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while initializing ERP.");
    } finally {
      setSubmitting(false);
    }
  }

  const reasonBanner = initialReason ? REASON_BANNERS[initialReason] : undefined;

  return (
    <div className="min-h-dvh bg-[#F7FAFC] text-[#243447] pt-safe pb-safe">
      <div className="mx-auto flex min-h-dvh max-w-6xl items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Desktop Brand & Architecture Overview Column (No fake numbers) */}
          <div className="hidden lg:col-span-6 lg:block">
            <div className="rounded-2xl border border-[#E4ECF2] bg-white p-8 shadow-[0_2px_8px_rgba(36,52,71,0.04)]">
              <BrandLogo
                subtitle="Shirt Manufacturing & Wholesale ERP"
                size="lg"
              />

              <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#243447]">
                Precision control from fabric roll to wholesale invoice.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#718096]">
                Designed for shirt manufacturers and garment distributors to
                manage raw materials, job-worker stitching, size-set assortments,
                and credit ledgers in one unified workspace.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {WORKFLOW_PILLARS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5"
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#69B6E6]/40 bg-[#EAF5FC] text-[#2787C9]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <p className="mt-2.5 text-xs font-semibold text-[#243447]">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#718096]">
                        {item.detail}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 flex items-center gap-2 border-t border-[#E4ECF2] pt-4 text-xs text-[#718096]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#229B70]" />
                <span>
                  Role-verified access, encrypted HTTP-only cookies, and
                  server-side MongoDB ledger validation.
                </span>
              </div>
            </div>
          </div>

          {/* Sign-in / Initial Bootstrap Card Column */}
          <div className="mx-auto w-full max-w-md lg:col-span-6">
            <div className="mb-6 flex flex-col items-center text-center lg:hidden">
              <BrandLogo
                subtitle="Shirt Manufacturing & Wholesale Distribution"
                size="lg"
              />
            </div>

            {status.loading ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-[#718096]">
                  Checking system connection...
                </CardContent>
              </Card>
            ) : !status.dbConfigured ||
              !status.authConfigured ||
              status.dbError ? (
              <Card className="border-[#D99B32]/50">
                <CardHeader>
                  <div className="flex items-center gap-2 text-[#8C6014]">
                    <Database className="h-5 w-5 text-[#D99B32]" />
                    <CardTitle>Database Configuration Required</CardTitle>
                  </div>
                  <CardDescription>
                    Connect MongoDB Atlas to activate VastraFlow ERP.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-[#718096]">
                  <p>
                    Add{" "}
                    <code className="rounded bg-[#EAF5FC] px-1.5 py-0.5 font-mono text-xs text-[#1B679D]">
                      MONGODB_URI
                    </code>{" "}
                    and{" "}
                    <code className="rounded bg-[#EAF5FC] px-1.5 py-0.5 font-mono text-xs text-[#1B679D]">
                      AUTH_SECRET
                    </code>{" "}
                    to your{" "}
                    <code className="rounded bg-[#F7FAFC] px-1.5 py-0.5 font-mono text-xs text-[#243447]">
                      .env.local
                    </code>{" "}
                    file and restart the server.
                  </p>
                </CardContent>
              </Card>
            ) : status.needsBootstrap ? (
              <Card className="border-[#69B6E6]/60 shadow-[0_4px_16px_rgba(36,52,71,0.06)]">
                <CardHeader>
                  <CardTitle className="text-xl">First-Time ERP Setup</CardTitle>
                  <CardDescription>
                    One-time initialization: create your business profile and
                    primary administrator account.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleBootstrap}
                    className="space-y-4"
                    noValidate
                  >
                    {error && (
                      <div
                        role="alert"
                        className="rounded-lg border border-[#D9534F]/35 bg-[#FDEEEE] px-3.5 py-2.5 text-xs font-medium text-[#A93532]"
                      >
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="bs-company">
                        Business / Factory Name *
                      </Label>
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                        <Input
                          id="bs-company"
                          className="pl-10"
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="e.g. Your Business Name"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="bs-owner">Proprietor Name</Label>
                        <Input
                          id="bs-owner"
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                          placeholder="Optional"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="bs-phone">Business Phone</Label>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                          <Input
                            id="bs-phone"
                            inputMode="tel"
                            className="pl-10"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="10-digit mobile"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3.5 border-t border-[#E4ECF2] pt-3.5">
                      <div className="space-y-1.5">
                        <Label htmlFor="bs-admin-name">
                          Admin Full Name *
                        </Label>
                        <Input
                          id="bs-admin-name"
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="Your full name"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="bs-username">Admin Username *</Label>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                          <Input
                            id="bs-username"
                            autoCapitalize="none"
                            autoCorrect="off"
                            className="pl-10"
                            value={adminUsername}
                            onChange={(e) => setAdminUsername(e.target.value)}
                            placeholder="e.g. admin"
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="bs-password">
                          Password (min 8 chars, letters + numbers) *
                        </Label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                          <Input
                            id="bs-password"
                            type={showPassword ? "text" : "password"}
                            className="pl-10 pr-12"
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            minLength={8}
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#718096] hover:text-[#243447]"
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {status.bootstrapKeyRequired && (
                        <div className="space-y-1.5">
                          <Label htmlFor="bs-setup-key">
                            One-Time Setup Authorization Key *
                          </Label>
                          <div className="relative">
                            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                            <Input
                              id="bs-setup-key"
                              type="password"
                              className="pl-10"
                              value={setupKey}
                              onChange={(e) => setSetupKey(e.target.value)}
                              placeholder="Enter BOOTSTRAP_SETUP_KEY"
                              required
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={submitting}
                    >
                      {submitting
                        ? "Initializing..."
                        : "Initialize ERP & Sign In"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            ) : (
              <Card className="shadow-[0_4px_16px_rgba(36,52,71,0.06)]">
                <CardHeader className="space-y-1.5">
                  <CardTitle className="text-xl">Sign In</CardTitle>
                  <CardDescription>
                    Enter your employee username and password to access your
                    workspace.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleLogin}
                    className="space-y-4"
                    noValidate
                  >
                    {reasonBanner && !error && (
                      <div
                        role="status"
                        className={
                          reasonBanner.tone === "warning"
                            ? "flex items-start gap-2.5 rounded-lg border border-[#D99B32]/40 bg-[#FDF6E8] px-3.5 py-2.5 text-xs font-medium text-[#8C6014]"
                            : "flex items-start gap-2.5 rounded-lg border border-[#69B6E6]/45 bg-[#EAF5FC] px-3.5 py-2.5 text-xs font-medium text-[#1B679D]"
                        }
                      >
                        {reasonBanner.tone === "warning" ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D99B32]" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2787C9]" />
                        )}
                        <span>{reasonBanner.text}</span>
                      </div>
                    )}

                    {error && (
                      <div
                        role="alert"
                        className={
                          isRateLimited
                            ? "flex items-start gap-2.5 rounded-lg border border-[#D99B32]/45 bg-[#FDF6E8] px-3.5 py-2.5 text-xs font-medium text-[#8C6014]"
                            : "rounded-lg border border-[#D9534F]/35 bg-[#FDEEEE] px-3.5 py-2.5 text-xs font-medium text-[#A93532]"
                        }
                      >
                        {isRateLimited && (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D99B32]" />
                        )}
                        <span>{error}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="login-username">Username</Label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                        <Input
                          id="login-username"
                          autoComplete="username"
                          autoCapitalize="none"
                          autoCorrect="off"
                          className="pl-10"
                          placeholder="e.g. admin"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="login-password">Password</Label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                        <Input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          className="pl-10 pr-12"
                          placeholder="Enter password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#718096] transition-colors hover:text-[#243447]"
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label
                      htmlFor="login-remember"
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3.5 py-2.5 text-xs text-[#718096] transition-colors hover:border-[#69B6E6]/60"
                    >
                      <input
                        id="login-remember"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-5 w-5 shrink-0 rounded border-[#E4ECF2] accent-[#2787C9]"
                      />
                      <span>
                        <span className="block font-semibold text-[#243447]">
                          Keep me signed in for 7 days
                        </span>
                        <span className="block text-xs text-[#718096]">
                          Default sessions expire after 12 hours. Stored only in
                          HTTP-only encrypted cookies.
                        </span>
                      </span>
                    </label>

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={submitting}
                    >
                      {submitting ? "Signing in..." : "Sign In"}
                    </Button>

                    <p className="text-center text-xs text-[#718096]">
                      Public sign-up is disabled. Employee accounts are
                      provisioned by your administrator.
                    </p>
                  </form>
                </CardContent>
              </Card>
            )}

            <div className="mt-5 flex items-center justify-center gap-2 text-xs text-[#718096] lg:hidden">
              <ShieldCheck className="h-4 w-4 text-[#229B70]" />
              <span>Encrypted HTTP-only session • Role-based ERP</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
