import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { updateUserSchema } from "@/lib/validation/phase1";
import { User, hashPassword } from "@/models/User";
import { recordAuditLog } from "@/models/AuditLog";
import type { UserRole } from "@/types/next-auth";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("users:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid user identifier");
    }

    const input = await parseBody(request, updateUserSchema);

    if (id === actor.id && input.isActive === false) {
      throw new ApiError(400, "You cannot deactivate your own active account");
    }
    if (id === actor.id && input.role && input.role !== "ADMIN") {
      throw new ApiError(400, "You cannot demote your own ADMIN role");
    }

    const updated = await withTransaction(async (session) => {
      const user = await User.findOne({ _id: id, isDeleted: false }).session(
        session
      );
      if (!user) {
        throw new ApiError(404, "User not found");
      }

      const prevRole = user.role;
      const prevActive = user.isActive;
      let shouldInvalidateSessions = Boolean(input.revokeSessions);

      if (input.name !== undefined) user.name = input.name;
      if (input.phone !== undefined) user.phone = input.phone;
      if (input.role !== undefined && input.role !== prevRole) {
        user.role = input.role as UserRole;
        shouldInvalidateSessions = true;
      }
      if (input.isActive !== undefined && input.isActive !== prevActive) {
        user.isActive = input.isActive;
        if (!input.isActive) {
          shouldInvalidateSessions = true;
        } else {
          user.failedLoginAttempts = 0;
          user.lockoutUntil = undefined;
        }
      }
      if (input.newPassword) {
        user.passwordHash = await hashPassword(input.newPassword);
        user.failedLoginAttempts = 0;
        user.lockoutUntil = undefined;
        shouldInvalidateSessions = true;
      }

      if (shouldInvalidateSessions) {
        user.sessionVersion = (user.sessionVersion || 1) + 1;
      }

      user.updatedBy = actor.id as never;
      await user.save({ session });

      await recordAuditLog(
        {
          actor,
          action: input.revokeSessions ? "SESSION_REVOKED" : "USER_UPDATED",
          entityType: "USER",
          entityId: user._id.toString(),
          entityLabel: user.username,
          summary: input.revokeSessions
            ? `Revoked active sessions for ${user.username}`
            : `Updated user ${user.username}`,
          metadata: {
            role: user.role,
            isActive: user.isActive,
            passwordReset: Boolean(input.newPassword),
            sessionsRevoked: shouldInvalidateSessions,
            sessionVersion: user.sessionVersion,
          },
        },
        session
      );

      return {
        _id: user._id,
        username: user.username,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
        sessionVersion: user.sessionVersion,
        lastLoginAt: user.lastLoginAt,
      };
    });

    return NextResponse.json(
      { user: updated },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
