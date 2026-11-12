import { forbidden, redirect } from "next/navigation";
import { Types } from "mongoose";
import { auth } from "@/auth";
import { ApiError } from "@/lib/api-utils";
import { dbConnect } from "@/lib/db";
import { User } from "@/models/User";
import {
  hasAnyPermission,
  hasPermission,
  type Permission,
} from "@/lib/auth/permissions";
import type { UserRole } from "@/types/next-auth";

export interface AuthenticatedActor {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  sessionVersion: number;
}

async function resolveVerifiedSessionActor(): Promise<{
  actor: AuthenticatedActor | null;
  reason?: "unauthenticated" | "expired" | "revoked" | "inactive";
}> {
  if (
    (!process.env.AUTH_SECRET && !process.env.NEXTAUTH_SECRET) ||
    !process.env.MONGODB_URI
  ) {
    return { actor: null, reason: "unauthenticated" };
  }

  const session = await auth();
  if (!session?.user?.id || !Types.ObjectId.isValid(session.user.id)) {
    return { actor: null, reason: "unauthenticated" };
  }

  if (session.expires) {
    const expiresMs = new Date(session.expires).getTime();
    if (!Number.isNaN(expiresMs) && expiresMs <= Date.now()) {
      return { actor: null, reason: "expired" };
    }
  }

  await dbConnect();
  const dbUser = await User.findById(session.user.id)
    .select("username name role isActive isDeleted sessionVersion")
    .lean();

  if (!dbUser || !dbUser.isActive || dbUser.isDeleted) {
    return { actor: null, reason: "inactive" };
  }

  const dbSessionVersion = dbUser.sessionVersion ?? 1;
  const tokenSessionVersion = Number(session.user.sessionVersion ?? 1);
  if (dbSessionVersion !== tokenSessionVersion) {
    return { actor: null, reason: "revoked" };
  }

  return {
    actor: {
      id: dbUser._id.toString(),
      username: dbUser.username,
      name: dbUser.name,
      role: dbUser.role,
      sessionVersion: dbSessionVersion,
    },
  };
}

export async function requireAuth(): Promise<AuthenticatedActor> {
  const { actor, reason } = await resolveVerifiedSessionActor();
  if (!actor) {
    if (reason === "revoked") {
      throw new ApiError(401, "Session has been invalidated. Please sign in again.");
    }
    if (reason === "inactive") {
      throw new ApiError(401, "User session is inactive or invalid");
    }
    throw new ApiError(401, "Authentication required");
  }
  return actor;
}

export async function requireRole(
  allowedRoles: UserRole[]
): Promise<AuthenticatedActor> {
  const actor = await requireAuth();
  if (!allowedRoles.includes(actor.role)) {
    throw new ApiError(403, "You do not have permission for this action");
  }
  return actor;
}

export async function requirePermission(
  permission: Permission
): Promise<AuthenticatedActor> {
  const actor = await requireAuth();
  if (!hasPermission(actor.role, permission)) {
    throw new ApiError(403, "You do not have permission for this action");
  }
  return actor;
}

export async function requireAnyPermission(
  permissions: readonly Permission[]
): Promise<AuthenticatedActor> {
  const actor = await requireAuth();
  if (!hasAnyPermission(actor.role, permissions)) {
    throw new ApiError(403, "You do not have permission for this action");
  }
  return actor;
}

export async function getOptionalVerifiedPageUser(): Promise<AuthenticatedActor | null> {
  const { actor } = await resolveVerifiedSessionActor();
  return actor;
}

export async function getAuthenticatedPageUser(): Promise<AuthenticatedActor> {
  const { actor, reason } = await resolveVerifiedSessionActor();
  if (!actor) {
    if (reason === "revoked" || reason === "expired") {
      redirect("/login?reason=session_expired");
    }
    redirect("/login");
  }
  return actor;
}

export async function requirePagePermission(
  permission: Permission
): Promise<AuthenticatedActor> {
  const actor = await getAuthenticatedPageUser();
  if (!hasPermission(actor.role, permission)) {
    forbidden();
  }
  return actor;
}

export async function requireAnyPagePermission(
  permissions: readonly Permission[]
): Promise<AuthenticatedActor> {
  const actor = await getAuthenticatedPageUser();
  if (!hasAnyPermission(actor.role, permissions)) {
    forbidden();
  }
  return actor;
}
