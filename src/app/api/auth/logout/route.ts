import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { auth } from "@/auth";
import { dbConnect } from "@/lib/db";
import { User } from "@/models/User";
import { recordAuditLog } from "@/models/AuditLog";
import { extractClientIp } from "@/lib/auth/rate-limit";

const COOKIE_NAMES_TO_CLEAR = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "authjs.callback-url",
  "__Secure-authjs.callback-url",
  "authjs.csrf-token",
  "__Host-authjs.csrf-token",
];

export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);

  try {
    const session = await auth();
    if (session?.user?.id && Types.ObjectId.isValid(session.user.id)) {
      await dbConnect();
      const updated = await User.findByIdAndUpdate(
        session.user.id,
        { $inc: { sessionVersion: 1 } },
        { returnDocument: "after" }
      ).lean();

      if (updated) {
        await recordAuditLog({
          actor: {
            id: updated._id.toString(),
            username: updated.username,
            name: updated.name,
            role: updated.role,
          },
          action: "USER_LOGOUT",
          entityType: "USER",
          entityId: updated._id.toString(),
          entityLabel: updated.username,
          summary: `${updated.name} (${updated.username}) signed out and invalidated active sessions`,
          ipAddress: ip,
        });
      }
    }
  } catch (error) {
    console.error("[Logout Revocation Warning]", error);
  }

  const response = NextResponse.json(
    { ok: true },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );

  for (const name of COOKIE_NAMES_TO_CLEAR) {
    response.cookies.set({
      name,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      secure: name.startsWith("__") || process.env.NODE_ENV === "production",
    });
  }

  return response;
}
