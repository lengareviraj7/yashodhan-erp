import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { Types } from "mongoose";
import {
  authConfig,
  DEFAULT_SESSION_SECONDS,
  REMEMBER_SESSION_SECONDS,
} from "@/auth.config";
import { dbConnect } from "@/lib/db";
import { User, verifyPassword } from "@/models/User";
import { recordAuditLog } from "@/models/AuditLog";
import { loginSchema } from "@/lib/validation/auth";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  extractClientIp,
  recordLoginFailure,
} from "@/lib/auth/rate-limit";

export class InvalidCredentialsError extends CredentialsSignin {
  code = "invalid_credentials";
}

export class TooManyAttemptsError extends CredentialsSignin {
  code = "too_many_attempts";
}

// Constant-time mitigation hash when username does not exist
const DUMMY_BCRYPT_HASH =
  "$2b$12$CwTycUXWue0Thq9StjUM0uJ8uP2X2P6P6E3fG4Q1Q2Y7H6vN3K2eW";

export async function authenticateUserWithCredentials(
  rawCredentials: unknown,
  headersLike?:
    | Headers
    | { get?: (name: string) => string | null }
    | null
) {
  const ip = extractClientIp(headersLike);
  const parsed = loginSchema.safeParse(rawCredentials);
  if (!parsed.success) {
    throw new InvalidCredentialsError();
  }

  const { username, password, rememberMe } = parsed.data;
  await dbConnect();

  const userDoc = await User.findOne({
    username,
    isDeleted: { $ne: true },
  }).select("+passwordHash");

  const rateCheck = await checkLoginRateLimit({
    username,
    ip,
    userLockoutUntil: userDoc?.lockoutUntil ?? null,
  });

  if (!rateCheck.allowed) {
    await recordAuditLog({
      actor: userDoc
        ? {
            id: userDoc._id.toString(),
            username: userDoc.username,
            name: userDoc.name,
            role: userDoc.role,
          }
        : {
            id: "anonymous",
            username,
            name: "Unauthenticated Client",
            role: "UNKNOWN",
          },
      action:
        rateCheck.reason === "IP_RATE_LIMITED"
          ? "LOGIN_RATE_LIMITED"
          : "LOGIN_BLOCKED_LOCKOUT",
      entityType: "USER",
      entityId: userDoc?._id?.toString(),
      entityLabel: username,
      summary: `Blocked login attempt for ${username} (${rateCheck.reason})`,
      metadata: {
        reason: rateCheck.reason,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      },
      ipAddress: ip,
    });
    throw new TooManyAttemptsError();
  }

  if (!userDoc || !userDoc.isActive || userDoc.isDeleted) {
    await verifyPassword(password, DUMMY_BCRYPT_HASH);
    const failure = await recordLoginFailure({ username, ip });
    await recordAuditLog({
      actor: {
        id: userDoc?._id?.toString() ?? "anonymous",
        username,
        name: userDoc?.name ?? "Unauthenticated Client",
        role: userDoc?.role ?? "UNKNOWN",
      },
      action: failure.lockedNow ? "ACCOUNT_LOCKED" : "LOGIN_FAILED",
      entityType: "USER",
      entityId: userDoc?._id?.toString(),
      entityLabel: username,
      summary: failure.lockedNow
        ? `Temporarily locked sign-in for ${username} after ${failure.attempts} failed attempts`
        : `Failed login attempt for ${username}`,
      metadata: {
        reason: userDoc ? "INACTIVE_USER" : "UNKNOWN_USER",
        attempts: failure.attempts,
        lockedNow: failure.lockedNow,
      },
      ipAddress: ip,
    });
    if (failure.lockedNow) {
      throw new TooManyAttemptsError();
    }
    throw new InvalidCredentialsError();
  }

  const passwordOk = await verifyPassword(password, userDoc.passwordHash);
  if (!passwordOk) {
    const failure = await recordLoginFailure({
      username,
      ip,
      userId: userDoc._id.toString(),
    });

    await recordAuditLog({
      actor: {
        id: userDoc._id.toString(),
        username: userDoc.username,
        name: userDoc.name,
        role: userDoc.role,
      },
      action: failure.lockedNow ? "ACCOUNT_LOCKED" : "LOGIN_FAILED",
      entityType: "USER",
      entityId: userDoc._id.toString(),
      entityLabel: userDoc.username,
      summary: failure.lockedNow
        ? `Account ${userDoc.username} temporarily locked after ${failure.attempts} failed attempts`
        : `Failed login attempt for ${userDoc.username}`,
      metadata: {
        attempts: failure.attempts,
        lockedNow: failure.lockedNow,
      },
      ipAddress: ip,
    });

    if (failure.lockedNow) {
      throw new TooManyAttemptsError();
    }
    throw new InvalidCredentialsError();
  }

  await clearLoginFailures({
    username,
    ip,
    userId: userDoc._id.toString(),
  });

  userDoc.lastLoginAt = new Date();
  if (!userDoc.sessionVersion) {
    userDoc.sessionVersion = 1;
  }
  await userDoc.save();

  await recordAuditLog({
    actor: {
      id: userDoc._id.toString(),
      username: userDoc.username,
      name: userDoc.name,
      role: userDoc.role,
    },
    action: "USER_LOGIN",
    entityType: "USER",
    entityId: userDoc._id.toString(),
    entityLabel: userDoc.username,
    summary: `${userDoc.name} (${userDoc.username}) signed in`,
    metadata: { rememberMe },
    ipAddress: ip,
  });

  return {
    id: userDoc._id.toString(),
    username: userDoc.username,
    name: userDoc.name,
    role: userDoc.role,
    sessionVersion: userDoc.sessionVersion ?? 1,
    rememberMe,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
        rememberMe: { label: "Remember session", type: "checkbox" },
      },
      async authorize(rawCredentials, request) {
        return authenticateUserWithCredentials(rawCredentials, request?.headers);
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        const rememberMe = Boolean(user.rememberMe);
        const ttlMs =
          (rememberMe ? REMEMBER_SESSION_SECONDS : DEFAULT_SESSION_SECONDS) *
          1000;

        token.id = user.id;
        token.username = user.username;
        token.name = user.name;
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 1;
        token.rememberMe = rememberMe;
        token.sessionExpiresAt = Date.now() + ttlMs;
        return token;
      }

      if (
        typeof token.sessionExpiresAt === "number" &&
        Date.now() > token.sessionExpiresAt
      ) {
        return null;
      }

      if (!token.id || !Types.ObjectId.isValid(String(token.id))) {
        return null;
      }

      await dbConnect();
      const dbUser = await User.findById(token.id)
        .select("username name role isActive isDeleted sessionVersion")
        .lean();

      if (!dbUser || !dbUser.isActive || dbUser.isDeleted) {
        return null;
      }

      const currentVersion = dbUser.sessionVersion ?? 1;
      const tokenVersion = Number(token.sessionVersion ?? 1);
      if (currentVersion !== tokenVersion) {
        return null;
      }

      token.username = dbUser.username;
      token.name = dbUser.name;
      token.role = dbUser.role;
      token.sessionVersion = currentVersion;
      return token;
    },
  },
});
