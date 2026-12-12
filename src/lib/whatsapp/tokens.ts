import crypto from "node:crypto";

export const DEFAULT_PUBLIC_LINK_EXPIRY_DAYS = 90;
export const MAX_PUBLIC_LINK_EXPIRY_DAYS = 365;

const PUBLIC_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

/** Generate a cryptographically random, URL-safe 256-bit token for `/i/[token]`. */
export function generateInvoicePublicToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Validate token shape before hitting the database so junk paths fail cleanly. */
export function isValidPublicTokenFormat(token?: string | null): token is string {
  return typeof token === "string" && PUBLIC_TOKEN_REGEX.test(token.trim());
}

/** Compute an expiration Date clamped between 1 and 365 days. */
export function computePublicTokenExpiry(
  expiryDays: number = DEFAULT_PUBLIC_LINK_EXPIRY_DAYS,
  from: Date = new Date()
): Date {
  const safeDays = Math.min(
    MAX_PUBLIC_LINK_EXPIRY_DAYS,
    Math.max(1, Math.round(Number.isFinite(expiryDays) ? expiryDays : DEFAULT_PUBLIC_LINK_EXPIRY_DAYS))
  );
  return new Date(from.getTime() + safeDays * 24 * 60 * 60 * 1000);
}

export interface InvoiceTokenStateInput {
  status?: string | null;
  publicToken?: string | null;
  publicTokenExpiresAt?: Date | string | null;
  publicTokenRevokedAt?: Date | string | null;
}

/** Check whether an invoice public link token is currently active and readable. */
export function isPublicTokenActive(
  invoice: InvoiceTokenStateInput | null | undefined,
  now: Date = new Date()
): boolean {
  if (!invoice) return false;
  if (invoice.status === "CANCELLED") return false;
  if (!isValidPublicTokenFormat(invoice.publicToken)) return false;
  if (invoice.publicTokenRevokedAt) return false;
  if (!invoice.publicTokenExpiresAt) return false;
  const expiresMs = new Date(invoice.publicTokenExpiresAt).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) return false;
  return true;
}
