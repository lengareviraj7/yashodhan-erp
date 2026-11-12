import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { createUserSchema } from "@/lib/validation/phase1";
import { User, hashPassword } from "@/models/User";
import { recordAuditLog } from "@/models/AuditLog";
import type { UserRole } from "@/types/next-auth";

export async function GET() {
  try {
    await requirePermission("users:manage");
    const users = await User.find({ isDeleted: false })
      .select("-passwordHash")
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json(
      { users },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("users:manage");
    const input = await parseBody(request, createUserSchema);

    const user = await withTransaction(async (session) => {
      const passwordHash = await hashPassword(input.password);
      const [created] = await User.create(
        [
          {
            username: input.username.toLowerCase(),
            name: input.name,
            email: input.email ? input.email.toLowerCase() : undefined,
            phone: input.phone,
            role: input.role as UserRole,
            passwordHash,
            isActive: true,
            sessionVersion: 1,
            createdBy: actor.id,
          },
        ],
        { session }
      );

      await recordAuditLog(
        {
          actor,
          action: "USER_CREATED",
          entityType: "USER",
          entityId: created._id.toString(),
          entityLabel: created.username,
          summary: `Created user ${created.name} (${created.username}) with role ${created.role}`,
          metadata: { role: created.role },
        },
        session
      );

      return {
        _id: created._id,
        username: created.username,
        name: created.name,
        email: created.email,
        phone: created.phone,
        role: created.role,
        isActive: created.isActive,
        sessionVersion: created.sessionVersion,
        createdAt: created.createdAt,
      };
    });

    return NextResponse.json(
      { user },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
