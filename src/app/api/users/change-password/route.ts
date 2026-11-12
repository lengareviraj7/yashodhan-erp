import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth-guards";
import { changePasswordSchema } from "@/lib/validation/phase1";
import { User, hashPassword, verifyPassword } from "@/models/User";
import { recordAuditLog } from "@/models/AuditLog";

export async function POST(request: Request) {
  try {
    const actor = await requireAuth();
    const input = await parseBody(request, changePasswordSchema);

    await withTransaction(async (session) => {
      const user = await User.findById(actor.id)
        .select("+passwordHash")
        .session(session);
      if (!user || !user.isActive || user.isDeleted) {
        throw new ApiError(404, "User account not found");
      }

      const ok = await verifyPassword(input.currentPassword, user.passwordHash);
      if (!ok) {
        throw new ApiError(400, "Current password is incorrect");
      }

      user.passwordHash = await hashPassword(input.newPassword);
      user.sessionVersion = (user.sessionVersion || 1) + 1;
      user.failedLoginAttempts = 0;
      user.lockoutUntil = undefined;
      await user.save({ session });

      await recordAuditLog(
        {
          actor,
          action: "PASSWORD_CHANGED",
          entityType: "USER",
          entityId: actor.id,
          entityLabel: actor.username,
          summary: `${actor.username} changed their password (existing sessions invalidated)`,
          metadata: { sessionVersion: user.sessionVersion },
        },
        session
      );
    });

    return NextResponse.json(
      { ok: true, requiresRelogin: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
