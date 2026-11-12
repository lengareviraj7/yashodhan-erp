import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { bootstrapSchema } from "@/lib/validation/phase1";
import { User, hashPassword } from "@/models/User";
import { ShopSettings } from "@/models/ShopSettings";
import { AuditLog, recordAuditLog } from "@/models/AuditLog";
import {
  checkAndConsumeBootstrapRateLimit,
  extractClientIp,
} from "@/lib/auth/rate-limit";

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET() {
  const authConfigured = Boolean(
    process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  );
  const bootstrapKeyRequired = Boolean(process.env.BOOTSTRAP_SETUP_KEY?.trim());

  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      {
        dbConfigured: false,
        authConfigured,
        needsBootstrap: false,
        bootstrapKeyRequired,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    await dbConnect();
    const userCount = await User.countDocuments();
    return NextResponse.json(
      {
        dbConfigured: true,
        authConfigured,
        needsBootstrap: userCount === 0,
        bootstrapKeyRequired,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[Bootstrap GET Error]", error);
    return NextResponse.json(
      {
        dbConfigured: true,
        authConfigured,
        dbError: true,
        needsBootstrap: false,
        bootstrapKeyRequired,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ip = extractClientIp(request.headers);
    const rateCheck = await checkAndConsumeBootstrapRateLimit(ip);
    if (!rateCheck.allowed) {
      throw new ApiError(
        429,
        "Too many setup attempts. Please wait a few minutes before retrying."
      );
    }

    const input = await parseBody(request, bootstrapSchema);

    const requiredSetupKey = process.env.BOOTSTRAP_SETUP_KEY?.trim();
    if (requiredSetupKey) {
      const provided = input.setupKey?.trim() ?? "";
      if (!provided || !timingSafeCompare(provided, requiredSetupKey)) {
        throw new ApiError(403, "Invalid initial setup authorization key");
      }
    }

    await dbConnect();
    await Promise.all([
      User.createCollection().catch(() => {}),
      ShopSettings.createCollection().catch(() => {}),
      AuditLog.createCollection().catch(() => {}),
    ]);

    const createdAdmin = await withTransaction(async (session) => {
      const existingCount = await User.countDocuments().session(session);
      if (existingCount > 0) {
        throw new ApiError(
          403,
          "System is already initialized. Public registration is disabled."
        );
      }

      const passwordHash = await hashPassword(input.password);
      const [user] = await User.create(
        [
          {
            username: input.username.toLowerCase(),
            name: input.name,
            phone: input.phone,
            passwordHash,
            role: "ADMIN",
            isActive: true,
            sessionVersion: 1,
          },
        ],
        { session }
      );

      await ShopSettings.findOneAndUpdate(
        { key: "DEFAULT" },
        {
          $set: {
            key: "DEFAULT",
            companyName: input.companyName,
            ownerName: input.ownerName,
            phone: input.phone,
            upiName: input.companyName,
            updatedBy: user._id,
          },
        },
        { upsert: true, returnDocument: "after", session }
      );

      await recordAuditLog(
        {
          actor: {
            id: user._id.toString(),
            username: user.username,
            name: user.name,
            role: user.role,
          },
          action: "SYSTEM_BOOTSTRAPPED",
          entityType: "USER",
          entityId: user._id.toString(),
          entityLabel: user.username,
          summary: `Initial administrator account ${user.username} created for ${input.companyName}`,
          ipAddress: ip,
        },
        session
      );

      return {
        id: user._id.toString(),
        username: user.username,
        name: user.name,
        role: user.role,
      };
    });

    return NextResponse.json(
      { ok: true, user: createdAdmin },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
