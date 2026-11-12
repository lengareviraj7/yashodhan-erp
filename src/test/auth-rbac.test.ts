import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { Types } from "mongoose";
import type { Session } from "next-auth";

const mockSessionHolder = vi.hoisted(() => ({
  value: null as Session | null,
}));

vi.mock("@/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/auth")>();
  return {
    ...actual,
    auth: vi.fn(async () => mockSessionHolder.value),
  };
});

import { authConfig, DEFAULT_SESSION_SECONDS, REMEMBER_SESSION_SECONDS } from "@/auth.config";
import {
  authenticateUserWithCredentials,
  InvalidCredentialsError,
  TooManyAttemptsError,
} from "@/auth";
import { dbConnect } from "@/lib/db";
import { User, hashPassword } from "@/models/User";
import { AuditLog } from "@/models/AuditLog";
import { RawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { ProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import {
  MAX_FAILED_LOGIN_ATTEMPTS,
  MAX_IP_LOGIN_FAILURES,
  checkLoginRateLimit,
} from "@/lib/auth/rate-limit";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth, requirePermission } from "@/lib/auth-guards";
import { buildSecurityHeaders } from "../../next.config";
import { loginSchema } from "@/lib/validation/auth";
import { createUserSchema } from "@/lib/validation/phase1";
import {
  GET as bootstrapGet,
  POST as bootstrapPost,
} from "@/app/api/bootstrap/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as usersGet, POST as usersPost } from "@/app/api/users/route";
import { PATCH as userPatch } from "@/app/api/users/[id]/route";
import { POST as changePasswordPost } from "@/app/api/users/change-password/route";
import {
  GET as settingsGet,
  PUT as settingsPut,
} from "@/app/api/settings/route";
import { GET as auditLogsGet } from "@/app/api/audit-logs/route";
import {
  GET as productsGet,
  POST as productsPost,
} from "@/app/api/products/route";
import { PATCH as productPatch } from "@/app/api/products/[id]/route";
import {
  GET as suppliersGet,
  POST as suppliersPost,
} from "@/app/api/suppliers/route";
import { PATCH as supplierPatch } from "@/app/api/suppliers/[id]/route";
import {
  GET as rawMaterialsGet,
  POST as rawMaterialsPost,
} from "@/app/api/raw-materials/route";
import { PATCH as rawMaterialPatch } from "@/app/api/raw-materials/[id]/route";
import { POST as rawMaterialAdjustPost } from "@/app/api/raw-materials/[id]/adjust/route";
import {
  GET as rawPurchasesGet,
  POST as rawPurchasesPost,
} from "@/app/api/raw-purchases/route";
import { GET as stockMovementsGet } from "@/app/api/stock-movements/route";
import { GET as searchGet } from "@/app/api/search/route";
import { GET as notificationsGet } from "@/app/api/notifications/route";
import { getPermittedNavItems, resolveRouteMeta } from "@/lib/navigation";

function setSessionForUser(user: {
  _id: Types.ObjectId | string;
  username: string;
  name: string;
  role: "ADMIN" | "STAFF" | "MANAGER" | "BILLING" | "ACCOUNTANT";
  sessionVersion?: number;
}) {
  mockSessionHolder.value = {
    user: {
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: user.role,
      sessionVersion: user.sessionVersion ?? 1,
      rememberMe: false,
    },
    expires: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  };
}

function makeHeaders(ip = "198.51.100.10") {
  return new Headers({ "x-forwarded-for": ip });
}

beforeEach(() => {
  mockSessionHolder.value = null;
  delete process.env.BOOTSTRAP_SETUP_KEY;
});

describe("Phase 3 — Authentication, Rate Limiting, Session Revocation & RBAC Security", () => {
  it("enforces password complexity, username validation, and Zod login parsing", () => {
    expect(
      createUserSchema.safeParse({
        username: "staff_one",
        name: "Counter Staff",
        role: "STAFF",
        password: "onlyletters",
      }).success
    ).toBe(false);

    expect(
      createUserSchema.safeParse({
        username: "Invalid Space",
        name: "Counter Staff",
        role: "STAFF",
        password: "Password@123",
      }).success
    ).toBe(false);

    const parsedLogin = loginSchema.safeParse({
      username: "  ADMIN ",
      password: "Password@123",
      rememberMe: "true",
    });
    expect(parsedLogin.success).toBe(true);
    if (parsedLogin.success) {
      expect(parsedLogin.data.username).toBe("admin");
      expect(parsedLogin.data.rememberMe).toBe(true);
    }
  });

  it("allows secure one-time bootstrap with optional setup key and blocks all public re-registration", async () => {
    process.env.BOOTSTRAP_SETUP_KEY = "Yashodhan-Init-2026";

    const initialStatusRes = await bootstrapGet();
    const initialStatus = await initialStatusRes.json();
    expect(initialStatus.needsBootstrap).toBe(true);
    expect(initialStatus.bootstrapKeyRequired).toBe(true);

    // Wrong setup key -> 403
    const badKeyReq = new Request("http://localhost/api/bootstrap", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.5" },
      body: JSON.stringify({
        companyName: "Yashodhan Shirts",
        name: "Owner Admin",
        username: "admin",
        password: "AdminPass@123",
        setupKey: "wrong-key",
      }),
    });
    const badKeyRes = await bootstrapPost(badKeyReq);
    expect(badKeyRes.status).toBe(403);

    // Correct setup key -> 201 creates ADMIN
    const okReq = new Request("http://localhost/api/bootstrap", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.5" },
      body: JSON.stringify({
        companyName: "Yashodhan Shirts",
        name: "Owner Admin",
        username: "admin",
        password: "AdminPass@123",
        setupKey: "Yashodhan-Init-2026",
      }),
    });
    const okRes = await bootstrapPost(okReq);
    expect(okRes.status).toBe(201);
    const okBody = await okRes.json();
    expect(okBody.user.role).toBe("ADMIN");

    const afterStatusRes = await bootstrapGet();
    const afterStatus = await afterStatusRes.json();
    expect(afterStatus.needsBootstrap).toBe(false);

    // Second registration attempt -> permanently blocked (403)
    const secondReq = new Request("http://localhost/api/bootstrap", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.5" },
      body: JSON.stringify({
        companyName: "Attacker Shop",
        name: "Attacker",
        username: "attacker",
        password: "Password@123",
        setupKey: "Yashodhan-Init-2026",
      }),
    });
    const secondRes = await bootstrapPost(secondReq);
    expect(secondRes.status).toBe(403);
    expect(await User.countDocuments()).toBe(1);
  });

  it("enforces login failure rate limiting, uniform anti-enumeration lockout, and unlock on reset", async () => {
    await dbConnect();
    const passwordHash = await hashPassword("ValidPass@123");
    const admin = await User.create({
      username: "bossadmin",
      name: "Boss Admin",
      passwordHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    });

    const ip = "198.51.100.77";

    // 4 failed attempts fail with InvalidCredentialsError; 5th locks account
    for (let i = 1; i < MAX_FAILED_LOGIN_ATTEMPTS; i++) {
      await expect(
        authenticateUserWithCredentials(
          { username: "bossadmin", password: "WrongPassword1" },
          makeHeaders(ip)
        )
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }

    await expect(
      authenticateUserWithCredentials(
        { username: "bossadmin", password: "WrongPassword1" },
        makeHeaders(ip)
      )
    ).rejects.toBeInstanceOf(TooManyAttemptsError);

    // Even with the CORRECT password, locked account cannot sign in from any IP
    await expect(
      authenticateUserWithCredentials(
        { username: "bossadmin", password: "ValidPass@123" },
        makeHeaders("198.51.100.88")
      )
    ).rejects.toBeInstanceOf(TooManyAttemptsError);

    const lockedUser = await User.findById(admin._id).lean();
    expect(lockedUser?.failedLoginAttempts).toBe(5);
    expect(lockedUser?.lockoutUntil).toBeTruthy();

    // Non-existent usernames hit the exact same 5-attempt lockout threshold (anti-enumeration)
    const probeIp = "198.51.100.99";
    for (let i = 1; i < MAX_FAILED_LOGIN_ATTEMPTS; i++) {
      await expect(
        authenticateUserWithCredentials(
          { username: "ghostuser", password: "WrongPassword1" },
          makeHeaders(probeIp)
        )
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    await expect(
      authenticateUserWithCredentials(
        { username: "ghostuser", password: "WrongPassword1" },
        makeHeaders(probeIp)
      )
    ).rejects.toBeInstanceOf(TooManyAttemptsError);

    // Verify expired lockout allows valid login and clears counters
    const futureCheck = await checkLoginRateLimit({
      username: "bossadmin",
      ip: "198.51.100.88",
      userLockoutUntil: new Date(Date.now() - 1000),
    });
    expect(futureCheck.allowed).toBe(true);

    // IP spray across different usernames locks the IP after MAX_IP_LOGIN_FAILURES
    const sprayIp = "198.51.100.123";
    for (let i = 0; i < MAX_IP_LOGIN_FAILURES; i++) {
      await authenticateUserWithCredentials(
        { username: `probe${i}`, password: "WrongPassword1" },
        makeHeaders(sprayIp)
      ).catch(() => undefined);
    }
    await expect(
      authenticateUserWithCredentials(
        { username: "freshprobe", password: "WrongPassword1" },
        makeHeaders(sprayIp)
      )
    ).rejects.toBeInstanceOf(TooManyAttemptsError);

    const lockedAuditCount = await AuditLog.countDocuments({
      action: "ACCOUNT_LOCKED",
    });
    expect(lockedAuditCount).toBeGreaterThanOrEqual(1);
  });

  it("supports secure rememberMe session lifetime and expires/invalidates tokens via sessionVersion", async () => {
    await dbConnect();
    const passwordHash = await hashPassword("StaffPass@123");
    const staff = await User.create({
      username: "counter1",
      name: "Counter Staff",
      passwordHash,
      role: "STAFF",
      isActive: true,
      sessionVersion: 1,
    });

    const signedIn = await authenticateUserWithCredentials(
      { username: "counter1", password: "StaffPass@123", rememberMe: true },
      makeHeaders("203.0.113.40")
    );
    expect(signedIn.rememberMe).toBe(true);
    expect(signedIn.sessionVersion).toBe(1);

    // Verify JWT expiry calculation for default (12h) vs rememberMe (7d)
    const shortJwt = await authConfig.callbacks!.jwt!({
      token: {},
      user: { ...signedIn, rememberMe: false },
    } as never);
    const shortTtlSec = Math.round(
      (Number(shortJwt?.sessionExpiresAt) - Date.now()) / 1000
    );
    expect(shortTtlSec).toBeGreaterThan(DEFAULT_SESSION_SECONDS - 10);
    expect(shortTtlSec).toBeLessThanOrEqual(DEFAULT_SESSION_SECONDS);

    const longJwt = await authConfig.callbacks!.jwt!({
      token: {},
      user: { ...signedIn, rememberMe: true },
    } as never);
    const longTtlSec = Math.round(
      (Number(longJwt?.sessionExpiresAt) - Date.now()) / 1000
    );
    expect(longTtlSec).toBeGreaterThan(REMEMBER_SESSION_SECONDS - 10);
    expect(longTtlSec).toBeLessThanOrEqual(REMEMBER_SESSION_SECONDS);

    // Expired JWT returns null
    const expiredJwt = await authConfig.callbacks!.jwt!({
      token: {
        id: staff._id.toString(),
        sessionExpiresAt: Date.now() - 5000,
      },
    } as never);
    expect(expiredJwt).toBeNull();

    // Active session passes requireAuth, then logout invalidates old sessionVersion
    setSessionForUser({
      _id: staff._id,
      username: staff.username,
      name: staff.name,
      role: "STAFF",
      sessionVersion: 1,
    });
    const actorBeforeLogout = await requireAuth();
    expect(actorBeforeLogout.username).toBe("counter1");

    const logoutRes = await logoutPost(
      new NextRequest("http://localhost/api/auth/logout", {
        method: "POST",
        headers: makeHeaders("203.0.113.40"),
      })
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("cache-control")).toBe("no-store");

    const updatedUser = await User.findById(staff._id).lean();
    expect(updatedUser?.sessionVersion).toBe(2);

    // Stale token holding sessionVersion=1 is rejected by requireAuth()!
    await expect(requireAuth()).rejects.toMatchObject({
      statusCode: 401,
    });

    // Updating password also bumps sessionVersion and rejects older token
    setSessionForUser({
      _id: staff._id,
      username: staff.username,
      name: staff.name,
      role: "STAFF",
      sessionVersion: 2,
    });
    const pwdRes = await changePasswordPost(
      new Request("http://localhost/api/users/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          currentPassword: "StaffPass@123",
          newPassword: "NewStaffPass@456",
        }),
      })
    );
    expect(pwdRes.status).toBe(200);
    const afterPwdUser = await User.findById(staff._id).lean();
    expect(afterPwdUser?.sessionVersion).toBe(3);

    // Old sessionVersion 2 now fails
    await expect(requireAuth()).rejects.toMatchObject({ statusCode: 401 });
  });

  it("strictly enforces ADMIN vs STAFF permissions across API endpoints and redacts cost fields for STAFF", async () => {
    await dbConnect();
    const adminHash = await hashPassword("AdminPass@123");
    const staffHash = await hashPassword("StaffPass@123");

    const [admin, staff] = await Promise.all([
      User.create({
        username: "admin1",
        name: "Owner",
        passwordHash: adminHash,
        role: "ADMIN",
        isActive: true,
        sessionVersion: 1,
      }),
      User.create({
        username: "staff1",
        name: "Sales Staff",
        passwordHash: staffHash,
        role: "STAFF",
        isActive: true,
        sessionVersion: 1,
      }),
    ]);

    // Seed product with costPricePaise + both FINISHED_GOOD & RAW_MATERIAL movements
    const style = await ProductStyle.create({
      styleCode: "YSH-900",
      name: "Royal Twill Shirt",
      category: "Formal",
      fabricType: "Cotton",
      gstRate: 5,
      status: "ACTIVE",
      createdBy: admin._id,
    });
    const variant = await ProductVariant.create({
      productStyleId: style._id,
      color: "White",
      size: "M",
      sku: "YSH-900-WHITE-M",
      costPricePaise: 24500, // Sensitive manufacturing cost ₹245.00
      wholesaleRatePaise: 42500, // Public wholesale selling rate ₹425.00
      mrpPaise: 79900,
      currentStock: 20,
      minStockLevel: 5,
      isActive: true,
      createdBy: admin._id,
    });
    const fabric = await RawMaterial.create({
      code: "FAB-100",
      name: "White Cotton 60s",
      materialType: "FABRIC",
      unit: "METER",
      currentStock: 100,
      avgCostPerUnitPaise: 13500,
      gstRate: 5,
      isActive: true,
      createdBy: admin._id,
    });
    await StockMovement.create({
      itemType: "FINISHED_GOOD",
      productStyleId: style._id,
      productVariantId: variant._id,
      skuLabel: variant.sku,
      size: "M",
      color: "White",
      movementType: "JOB_RECEIVE",
      quantityDelta: 20,
      balanceAfter: 20,
      unit: "PIECE",
      unitCostPaise: 24500,
      totalValuePaise: 490000,
      referenceType: "PRODUCTION_RECEIPT",
      referenceId: style._id,
      referenceNumber: "PRD-001",
      createdBy: admin._id,
      createdByName: admin.name,
    });
    await StockMovement.create({
      itemType: "RAW_MATERIAL",
      rawMaterialId: fabric._id,
      skuLabel: fabric.code,
      movementType: "PURCHASE_IN",
      quantityDelta: 100,
      balanceAfter: 100,
      unit: "METER",
      unitCostPaise: 13500,
      totalValuePaise: 1350000,
      referenceType: "FABRIC_PURCHASE",
      referenceId: fabric._id,
      referenceNumber: "PUR-001",
      createdBy: admin._id,
      createdByName: admin.name,
    });

    // 1. Verify permission matrix directly
    expect(hasPermission("STAFF", "billing:create")).toBe(true);
    expect(hasPermission("STAFF", "customers:view")).toBe(true);
    expect(hasPermission("STAFF", "payments:record")).toBe(true);
    expect(hasPermission("STAFF", "inventory:view")).toBe(true);
    expect(hasPermission("STAFF", "reports:profit")).toBe(false);
    expect(hasPermission("STAFF", "users:manage")).toBe(false);
    expect(hasPermission("STAFF", "financial:modify")).toBe(false);
    expect(hasPermission("STAFF", "products:cost")).toBe(false);
    expect(hasPermission("ADMIN", "reports:profit")).toBe(true);
    expect(hasPermission("ADMIN", "users:manage")).toBe(true);
    expect(hasPermission("ADMIN", "settings:edit")).toBe(true);

    // 2. Unauthenticated API calls must return 401
    mockSessionHolder.value = null;
    expect((await usersGet()).status).toBe(401);
    expect((await settingsGet()).status).toBe(401);
    expect(
      (await auditLogsGet(new NextRequest("http://localhost/api/audit-logs")))
        .status
    ).toBe(401);
    expect(
      (await productsGet(new NextRequest("http://localhost/api/products")))
        .status
    ).toBe(401);
    expect(
      (await suppliersGet(new NextRequest("http://localhost/api/suppliers")))
        .status
    ).toBe(401);

    // 3. STAFF Restrictions across sensitive API routes
    setSessionForUser({
      _id: staff._id,
      username: staff.username,
      name: staff.name,
      role: "STAFF",
      sessionVersion: 1,
    });

    expect((await usersGet()).status).toBe(403);
    expect(
      (
        await usersPost(
          new Request("http://localhost/api/users", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              username: "rogue",
              name: "Rogue",
              role: "ADMIN",
              password: "Password@123",
            }),
          })
        )
      ).status
    ).toBe(403);
    expect((await settingsGet()).status).toBe(403);
    expect(
      (
        await settingsPut(
          new Request("http://localhost/api/settings", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ companyName: "Hijacked" }),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (await auditLogsGet(new NextRequest("http://localhost/api/audit-logs")))
        .status
    ).toBe(403);
    expect(
      (await suppliersGet(new NextRequest("http://localhost/api/suppliers")))
        .status
    ).toBe(403);
    expect(
      (
        await suppliersPost(
          new Request("http://localhost/api/suppliers", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: "Test Sup", partyType: "FABRIC_SUPPLIER" }),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await rawMaterialsGet(
          new NextRequest("http://localhost/api/raw-materials")
        )
      ).status
    ).toBe(403);
    expect(
      (
        await rawMaterialsPost(
          new Request("http://localhost/api/raw-materials", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ code: "F1", name: "Fabric", materialType: "FABRIC" }),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await rawPurchasesGet(
          new NextRequest("http://localhost/api/raw-purchases")
        )
      ).status
    ).toBe(403);
    expect(
      (
        await rawPurchasesPost(
          new Request("http://localhost/api/raw-purchases", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await productsPost(
          new Request("http://localhost/api/products", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403);

    // STAFF CAN read product catalog & finished stock, WITHOUT costPricePaise or raw materials!
    const staffProdRes = await productsGet(
      new NextRequest("http://localhost/api/products")
    );
    expect(staffProdRes.status).toBe(200);
    const staffProdBody = await staffProdRes.json();
    expect(staffProdBody.products).toHaveLength(1);
    expect(staffProdBody.products[0].variants[0].wholesaleRatePaise).toBe(42500);
    expect(staffProdBody.products[0].variants[0].costPricePaise).toBeUndefined();
    expect(staffProdBody.products[0].sizes[0].costPricePaise).toBeUndefined();

    expect(
      (
        await stockMovementsGet(
          new NextRequest("http://localhost/api/stock-movements?itemType=RAW_MATERIAL")
        )
      ).status
    ).toBe(403);

    const staffMoveRes = await stockMovementsGet(
      new NextRequest("http://localhost/api/stock-movements")
    );
    expect(staffMoveRes.status).toBe(200);
    const staffMoveBody = await staffMoveRes.json();
    expect(staffMoveBody.movements).toHaveLength(1);
    expect(staffMoveBody.movements[0].itemType).toBe("FINISHED_GOOD");
    expect(staffMoveBody.movements[0].unitCostPaise).toBeUndefined();
    expect(staffMoveBody.movements[0].totalValuePaise).toBeUndefined();

    // 4. ADMIN has full access including costs, users, settings, audit logs, and revocation
    setSessionForUser({
      _id: admin._id,
      username: admin.username,
      name: admin.name,
      role: "ADMIN",
      sessionVersion: 1,
    });

    await expect(requirePermission("reports:profit")).resolves.toMatchObject({
      role: "ADMIN",
    });

    const adminUsersRes = await usersGet();
    expect(adminUsersRes.status).toBe(200);
    expect((await adminUsersRes.json()).users).toHaveLength(2);

    expect((await settingsGet()).status).toBe(200);

    // ReDoS-safe regex search in /api/audit-logs does not throw
    const auditRes = await auditLogsGet(
      new NextRequest("http://localhost/api/audit-logs?search=%5Bunclosed(((")
    );
    expect(auditRes.status).toBe(200);

    const adminProdRes = await productsGet(
      new NextRequest("http://localhost/api/products")
    );
    expect(adminProdRes.status).toBe(200);
    const adminProdBody = await adminProdRes.json();
    expect(adminProdBody.products[0].variants[0].costPricePaise).toBe(24500);

    const adminMoveRes = await stockMovementsGet(
      new NextRequest("http://localhost/api/stock-movements")
    );
    expect(adminMoveRes.status).toBe(200);
    const adminMoveBody = await adminMoveRes.json();
    expect(adminMoveBody.movements).toHaveLength(2);
    expect(adminMoveBody.movements[0].unitCostPaise).toBeGreaterThan(0);

    // Admin revoking staff session increments staff.sessionVersion -> 2
    const revokeRes = await userPatch(
      new NextRequest(`http://localhost/api/users/${staff._id.toString()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revokeSessions: true }),
      }),
      { params: Promise.resolve({ id: staff._id.toString() }) }
    );
    expect(revokeRes.status).toBe(200);
    expect((await revokeRes.json()).user.sessionVersion).toBe(2);
  });

  it("validates ObjectId route parameters cleanly and builds hardened HTTP security headers", async () => {
    await dbConnect();
    const adminHash = await hashPassword("AdminPass@123");
    const admin = await User.create({
      username: "admin_idcheck",
      name: "Owner",
      passwordHash: adminHash,
      role: "ADMIN",
      isActive: true,
      sessionVersion: 1,
    });
    setSessionForUser({
      _id: admin._id,
      username: admin.username,
      name: admin.name,
      role: "ADMIN",
      sessionVersion: 1,
    });

    const badUserPatch = await userPatch(
      new NextRequest("http://localhost/api/users/not-a-valid-id", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Test" }),
      }),
      { params: Promise.resolve({ id: "not-a-valid-id" }) }
    );
    expect(badUserPatch.status).toBe(400);

    const badProductPatch = await productPatch(
      new NextRequest("http://localhost/api/products/bad-id", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badProductPatch.status).toBe(400);

    const badSupplierPatch = await supplierPatch(
      new NextRequest("http://localhost/api/suppliers/bad-id", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badSupplierPatch.status).toBe(400);

    const badMatPatch = await rawMaterialPatch(
      new NextRequest("http://localhost/api/raw-materials/bad-id", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badMatPatch.status).toBe(400);

    const badMatAdjust = await rawMaterialAdjustPost(
      new NextRequest("http://localhost/api/raw-materials/bad-id/adjust", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badMatAdjust.status).toBe(400);

    const badStockFilter = await stockMovementsGet(
      new NextRequest("http://localhost/api/stock-movements?productStyleId=invalid-id")
    );
    expect(badStockFilter.status).toBe(400);

    const prodHeaders = buildSecurityHeaders(true);
    const prodMap = new Map(prodHeaders.map((h) => [h.key, h.value]));
    expect(prodMap.get("X-Frame-Options")).toBe("DENY");
    expect(prodMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(prodMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(prodMap.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(prodMap.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(prodMap.get("Content-Security-Policy")).not.toContain("'unsafe-eval'");
  });

  it("enforces authentication & RBAC filtering on /api/search, /api/notifications, and navigation metadata", async () => {
    await dbConnect();
    const adminHash = await hashPassword("AdminPass@123");
    const staffHash = await hashPassword("StaffPass@123");

    const [admin, staff] = await Promise.all([
      User.create({
        username: "search_admin",
        name: "Search Admin",
        passwordHash: adminHash,
        role: "ADMIN",
        isActive: true,
        sessionVersion: 1,
      }),
      User.create({
        username: "search_staff",
        name: "Search Staff",
        passwordHash: staffHash,
        role: "STAFF",
        isActive: true,
        sessionVersion: 1,
      }),
    ]);

    const style = await ProductStyle.create({
      styleCode: "SKY-101",
      name: "Sky Blue Poplin Formal",
      category: "Formal",
      fabricType: "Cotton",
      gstRate: 5,
      status: "ACTIVE",
      createdBy: admin._id,
    });
    await ProductVariant.create({
      productStyleId: style._id,
      color: "Sky",
      size: "L",
      sku: "SKY-101-SKY-L",
      costPricePaise: 25000,
      wholesaleRatePaise: 45000,
      currentStock: 2, // <= minStockLevel triggers alert
      minStockLevel: 10,
      isActive: true,
      createdBy: admin._id,
    });
    await RawMaterial.create({
      code: "SKY-FAB-1",
      name: "Sky Poplin Roll",
      materialType: "FABRIC",
      unit: "METER",
      currentStock: 5, // <= reorderLevel triggers alert (only for ADMIN)
      reorderLevel: 50,
      avgCostPerUnitPaise: 12000,
      gstRate: 5,
      isActive: true,
      createdBy: admin._id,
    });

    // Unauthenticated rejected
    mockSessionHolder.value = null;
    expect(
      (await searchGet(new NextRequest("http://localhost/api/search?q=SKY"))).status
    ).toBe(401);
    expect((await notificationsGet()).status).toBe(401);

    // STAFF gets Product/SKU search + finished stock alert, NEVER raw material alerts or raw material search hits
    setSessionForUser({
      _id: staff._id,
      username: staff.username,
      name: staff.name,
      role: "STAFF",
      sessionVersion: 1,
    });
    const staffSearchRes = await searchGet(
      new NextRequest("http://localhost/api/search?q=SKY")
    );
    expect(staffSearchRes.status).toBe(200);
    const staffSearchBody = await staffSearchRes.json();
    expect(
      staffSearchBody.results.some((r: { category: string }) => r.category === "RAW_MATERIAL")
    ).toBe(false);
    expect(
      staffSearchBody.results.some((r: { category: string }) => r.category === "PRODUCT")
    ).toBe(true);

    const staffNotifRes = await notificationsGet();
    expect(staffNotifRes.status).toBe(200);
    const staffNotifBody = await staffNotifRes.json();
    expect(staffNotifBody.notifications).toHaveLength(1);
    expect(staffNotifBody.notifications[0].href).toBe("/inventory?tab=low-stock");

    // ADMIN sees both finished variant and raw material alerts + search hits
    setSessionForUser({
      _id: admin._id,
      username: admin.username,
      name: admin.name,
      role: "ADMIN",
      sessionVersion: 1,
    });
    const adminSearchRes = await searchGet(
      new NextRequest("http://localhost/api/search?q=SKY")
    );
    expect(adminSearchRes.status).toBe(200);
    const adminSearchBody = await adminSearchRes.json();
    expect(
      adminSearchBody.results.some((r: { category: string }) => r.category === "RAW_MATERIAL")
    ).toBe(true);

    // ReDoS-safe regex characters don't fail
    const regexRes = await searchGet(
      new NextRequest("http://localhost/api/search?q=%5B((SKY")
    );
    expect(regexRes.status).toBe(200);

    const adminNotifRes = await notificationsGet();
    const adminNotifBody = await adminNotifRes.json();
    expect(adminNotifBody.unreadCount).toBe(2);

    // Navigation config verification
    const adminNav = getPermittedNavItems("ADMIN");
    const staffNav = getPermittedNavItems("STAFF");
    expect(adminNav.length).toBeGreaterThanOrEqual(14);
    expect(staffNav.some((i) => i.href === "/reports")).toBe(false);
    expect(staffNav.some((i) => i.href === "/billing")).toBe(true);
    expect(resolveRouteMeta("/products", "STAFF").title).toBe("Products");
  });
});
