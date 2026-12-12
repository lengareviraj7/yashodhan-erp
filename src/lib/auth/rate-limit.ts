import mongoose from "mongoose";
import { dbConnect } from "@/lib/db";
import { User } from "@/models/User";

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const MAX_IP_LOGIN_FAILURES = 15;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
export const MAX_BOOTSTRAP_ATTEMPTS_PER_IP = 10;
export const BOOTSTRAP_WINDOW_MS = 15 * 60 * 1000;
export const MAX_PUBLIC_INVOICE_REQUESTS_PER_IP = 60;
export const PUBLIC_INVOICE_WINDOW_MS = 5 * 60 * 1000;

interface RateLimitDoc {
  key: string;
  count: number;
  resetAt: Date;
  lockoutUntil?: Date | null;
  expiresAt: Date;
}

let indexedDatabase: unknown = null;

async function getRateLimitCollection() {
  await dbConnect();
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database connection not ready");
  }
  const collection = db.collection<RateLimitDoc>("auth_rate_limits");
  if (indexedDatabase !== db) {
    await Promise.all([
      collection.createIndex({ key: 1 }, { unique: true, background: true }),
      collection.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, background: true }
      ),
    ]);
    indexedDatabase = db;
  }
  return collection;
}

export function extractClientIp(
  headersLike?:
    | Headers
    | { get?: (name: string) => string | null }
    | null
): string {
  if (!headersLike || typeof headersLike.get !== "function") {
    return "unknown";
  }

  const forwardedFor = headersLike.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return sanitizeIp(first);
  }

  const realIp =
    headersLike.get("x-real-ip") ?? headersLike.get("cf-connecting-ip");
  if (realIp?.trim()) {
    return sanitizeIp(realIp.trim());
  }

  return "unknown";
}

function sanitizeIp(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9.:_-]/g, "")
    .slice(0, 64) || "unknown";
}

async function incrementCounter(
  key: string,
  windowMs: number,
  now: Date,
  maxBeforeLock?: { threshold: number; lockoutMs: number }
): Promise<RateLimitDoc> {
  const col = await getRateLimitCollection();

  // Remove stale doc whose window & lockout have both expired
  await col.deleteOne({
    key,
    resetAt: { $lte: now },
    $or: [{ lockoutUntil: null }, { lockoutUntil: { $exists: false } }, { lockoutUntil: { $lte: now } }],
  });

  const resetAt = new Date(now.getTime() + windowMs);
  const expiresAt = new Date(
    now.getTime() + Math.max(windowMs, maxBeforeLock?.lockoutMs ?? 0) + 60_000
  );

  let updated: RateLimitDoc | null = null;
  try {
    updated = await col.findOneAndUpdate(
      { key },
      {
        $inc: { count: 1 },
        $setOnInsert: { key, resetAt },
        $set: { expiresAt },
      },
      { upsert: true, returnDocument: "after" }
    );
  } catch (err) {
    // Handle concurrent first-upsert race safely
    const code = (err as { code?: number })?.code;
    if (code !== 11000) throw err;
    updated = await col.findOneAndUpdate(
      { key },
      { $inc: { count: 1 }, $set: { expiresAt } },
      { returnDocument: "after" }
    );
  }

  if (!updated) {
    throw new Error("Failed to record rate limit counter");
  }

  if (
    maxBeforeLock &&
    updated.count >= maxBeforeLock.threshold &&
    (!updated.lockoutUntil || updated.lockoutUntil.getTime() <= now.getTime())
  ) {
    const lockoutUntil = new Date(now.getTime() + maxBeforeLock.lockoutMs);
    const lockExpiresAt = new Date(lockoutUntil.getTime() + 60_000);
    await col.updateOne(
      { key },
      { $set: { lockoutUntil, expiresAt: lockExpiresAt } }
    );
    updated.lockoutUntil = lockoutUntil;
  }

  return updated;
}

export interface LoginRateCheckResult {
  allowed: boolean;
  reason?: "ACCOUNT_LOCKED" | "IP_RATE_LIMITED";
  retryAfterSeconds: number;
}

export async function checkLoginRateLimit(params: {
  username: string;
  ip: string;
  userLockoutUntil?: Date | null;
  now?: Date;
}): Promise<LoginRateCheckResult> {
  const now = params.now ?? new Date();
  const normalizedUsername = params.username.trim().toLowerCase();
  const ip = sanitizeIp(params.ip);

  if (
    params.userLockoutUntil &&
    params.userLockoutUntil.getTime() > now.getTime()
  ) {
    return {
      allowed: false,
      reason: "ACCOUNT_LOCKED",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((params.userLockoutUntil.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  const col = await getRateLimitCollection();
  const ipKey = `login:ip:${ip}`;
  const ipUserKey = `login:ip_user:${ip}:${normalizedUsername}`;

  const docs = await col.find({ key: { $in: [ipKey, ipUserKey] } }).toArray();
  const ipDoc = docs.find((d) => d.key === ipKey);
  const ipUserDoc = docs.find((d) => d.key === ipUserKey);

  if (
    ipDoc &&
    ipDoc.resetAt.getTime() > now.getTime() &&
    ipDoc.count >= MAX_IP_LOGIN_FAILURES
  ) {
    return {
      allowed: false,
      reason: "IP_RATE_LIMITED",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((ipDoc.resetAt.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  if (ipUserDoc?.lockoutUntil && ipUserDoc.lockoutUntil.getTime() > now.getTime()) {
    return {
      allowed: false,
      reason: "ACCOUNT_LOCKED",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((ipUserDoc.lockoutUntil.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  if (
    ipUserDoc &&
    ipUserDoc.resetAt.getTime() > now.getTime() &&
    ipUserDoc.count >= MAX_FAILED_LOGIN_ATTEMPTS
  ) {
    return {
      allowed: false,
      reason: "ACCOUNT_LOCKED",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((ipUserDoc.resetAt.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export interface RecordFailureResult {
  lockedNow: boolean;
  attempts: number;
  lockoutUntil?: Date;
}

export async function recordLoginFailure(params: {
  username: string;
  ip: string;
  userId?: string;
  now?: Date;
}): Promise<RecordFailureResult> {
  const now = params.now ?? new Date();
  const normalizedUsername = params.username.trim().toLowerCase();
  const ip = sanitizeIp(params.ip);

  const ipKey = `login:ip:${ip}`;
  const ipUserKey = `login:ip_user:${ip}:${normalizedUsername}`;

  const [, ipUserDoc] = await Promise.all([
    incrementCounter(ipKey, LOGIN_WINDOW_MS, now),
    incrementCounter(ipUserKey, LOGIN_WINDOW_MS, now, {
      threshold: MAX_FAILED_LOGIN_ATTEMPTS,
      lockoutMs: LOGIN_LOCKOUT_MS,
    }),
  ]);

  let userAttempts = ipUserDoc.count;
  let lockoutUntil = ipUserDoc.lockoutUntil ?? undefined;
  let lockedNow = Boolean(
    lockoutUntil && lockoutUntil.getTime() > now.getTime()
  );

  if (params.userId) {
    const userDoc = await User.findById(params.userId);
    if (userDoc) {
      const windowExpired =
        !userDoc.lastFailedLoginAt ||
        now.getTime() - userDoc.lastFailedLoginAt.getTime() > LOGIN_WINDOW_MS;

      const nextAttempts = windowExpired
        ? 1
        : (userDoc.failedLoginAttempts ?? 0) + 1;

      userDoc.failedLoginAttempts = nextAttempts;
      userDoc.lastFailedLoginAt = now;

      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        const userLock = new Date(now.getTime() + LOGIN_LOCKOUT_MS);
        userDoc.lockoutUntil = userLock;
        lockoutUntil = userLock;
        lockedNow = true;
      }

      await userDoc.save();
      userAttempts = Math.max(userAttempts, nextAttempts);
    }
  }

  return {
    lockedNow,
    attempts: userAttempts,
    lockoutUntil,
  };
}

export async function clearLoginFailures(params: {
  username: string;
  ip: string;
  userId?: string;
}): Promise<void> {
  const normalizedUsername = params.username.trim().toLowerCase();
  const ip = sanitizeIp(params.ip);
  const col = await getRateLimitCollection();

  await col.deleteOne({ key: `login:ip_user:${ip}:${normalizedUsername}` });

  if (params.userId) {
    await User.updateOne(
      { _id: params.userId },
      {
        $set: { failedLoginAttempts: 0 },
        $unset: { lockoutUntil: 1, lastFailedLoginAt: 1 },
      }
    );
  }
}

export async function checkAndConsumeBootstrapRateLimit(
  ip: string,
  now: Date = new Date()
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const cleanIp = sanitizeIp(ip);
  const doc = await incrementCounter(
    `bootstrap:ip:${cleanIp}`,
    BOOTSTRAP_WINDOW_MS,
    now
  );

  if (doc.count > MAX_BOOTSTRAP_ATTEMPTS_PER_IP) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((doc.resetAt.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function checkAndConsumePublicInvoiceRateLimit(
  ip: string,
  now: Date = new Date()
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const cleanIp = sanitizeIp(ip);
  const doc = await incrementCounter(
    `public_invoice:ip:${cleanIp}`,
    PUBLIC_INVOICE_WINDOW_MS,
    now
  );

  if (doc.count > MAX_PUBLIC_INVOICE_REQUESTS_PER_IP) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((doc.resetAt.getTime() - now.getTime()) / 1000)
      ),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
