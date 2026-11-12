import { describe, it, expect } from "vitest";
import { withTransaction, dbConnect } from "@/lib/db";
import { User, hashPassword, verifyPassword } from "@/models/User";
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { AuditLog, recordAuditLog } from "@/models/AuditLog";
import { getNextSequence } from "@/models/InvoiceCounter";
import {
  bootstrapSchema,
  createUserSchema,
  companySettingsSchema,
} from "@/lib/validation/phase1";
import { roundRupee, formatINR } from "@/lib/format";
import { GET as healthGet } from "@/app/api/health/route";

describe("Phase 1 — Foundation, Auth Hashing, Transactions & Audit Logs", () => {
  it("hashes and verifies user passwords securely with bcryptjs", async () => {
    const hash = await hashPassword("StrongPass@2026");
    expect(hash).not.toBe("StrongPass@2026");
    expect(hash.startsWith("$2")).toBe(true);

    expect(await verifyPassword("StrongPass@2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("hides passwordHash by default on User queries", async () => {
    await dbConnect();
    const passwordHash = await hashPassword("AdminPass@123");
    await User.create({
      username: "admin",
      name: "Yashodhan Admin",
      passwordHash,
      role: "ADMIN",
      isActive: true,
    });

    const publicUser = await User.findOne({ username: "admin" }).lean();
    expect(publicUser).toBeTruthy();
    expect((publicUser as { passwordHash?: string }).passwordHash).toBeUndefined();

    const authUser = await User.findOne({ username: "admin" })
      .select("+passwordHash")
      .lean();
    expect(authUser?.passwordHash).toBe(passwordHash);
  });

  it("rolls back all writes when a MongoDB transaction throws an error", async () => {
    await dbConnect();
    const passwordHash = await hashPassword("TestPass@123");

    await expect(
      withTransaction(async (session) => {
        const [u] = await User.create(
          [
            {
              username: "rollbackuser",
              name: "Rollback Test",
              passwordHash,
              role: "INVALID_ROLE" as never,
            },
          ],
          { session }
        ).catch(async () => {
          const [valid] = await User.create(
            [
              {
                username: "rollbackuser",
                name: "Rollback Test",
                passwordHash,
                role: "BILLING",
                isActive: true,
              },
            ],
            { session }
          );
          await recordAuditLog(
            {
              actor: {
                id: valid._id.toString(),
                username: valid.username,
                name: valid.name,
                role: valid.role,
              },
              action: "USER_CREATED",
              entityType: "USER",
              summary: "Should be rolled back",
            },
            session
          );
          throw new Error("Simulated mid-transaction failure");
        });
        return u;
      })
    ).rejects.toThrow("Simulated mid-transaction failure");

    expect(await User.countDocuments({ username: "rollbackuser" })).toBe(0);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("commits sequential invoice counters and audit logs inside transactions", async () => {
    const seqNumbers = await withTransaction(async (session) => {
      const n1 = await getNextSequence("SALES_INVOICE", "VFL", session);
      const n2 = await getNextSequence("SALES_INVOICE", "VFL", session);
      await recordAuditLog(
        {
          actor: {
            id: "sys",
            username: "admin",
            name: "Admin",
            role: "ADMIN",
          },
          action: "INVOICE_TEST",
          entityType: "SALES_INVOICE",
          summary: `Issued ${n1} and ${n2}`,
          metadata: { password: "should-be-stripped", invoice: n1 },
        },
        session
      );
      return [n1, n2];
    });

    const year = new Date().getFullYear();
    expect(seqNumbers).toEqual([`VFL-${year}-0001`, `VFL-${year}-0002`]);

    const log = await AuditLog.findOne({ action: "INVOICE_TEST" }).lean();
    expect(log).toBeTruthy();
    expect(log?.metadata?.invoice).toBe(`VFL-${year}-0001`);
    expect(log?.metadata?.password).toBeUndefined();
  });

  it("creates default ShopSettings singleton safely", async () => {
    await dbConnect();
    const s1 = await getShopSettings();
    const s2 = await getShopSettings();
    expect(s1.companyName).toBe("Yashodhan Garments");
    expect(s1._id.toString()).toBe(s2._id.toString());
    expect(await ShopSettings.countDocuments()).toBe(1);
  });

  it("validates Zod input schemas and INR formatting helpers", () => {
    expect(
      bootstrapSchema.safeParse({
        companyName: "Yashodhan Shirts",
        username: "admin",
        name: "Owner",
        password: "short",
      }).success
    ).toBe(false);

    expect(
      createUserSchema.safeParse({
        username: "billing1",
        name: "Counter Staff",
        role: "BILLING",
        password: "Password@123",
      }).success
    ).toBe(true);

    expect(
      companySettingsSchema.safeParse({
        companyName: "Yashodhan Garments",
        invoicePrefix: "VFL",
        jobChallanPrefix: "JOB",
        purchasePrefix: "PUR",
        returnPrefix: "SRN",
        receiptPrefix: "RCP",
        paymentPrefix: "PAY",
        expensePrefix: "EXP",
        defaultSizes: ["S", "M", "L", "XL", "XXL"],
        lowStockThreshold: 12,
      }).success
    ).toBe(true);

    expect(roundRupee(1245.4)).toEqual({ rounded: 1245, roundOff: -0.4 });
    expect(roundRupee(1245.6)).toEqual({ rounded: 1246, roundOff: 0.4 });
    expect(formatINR(125000)).toContain("1,25,000.00");
  });

  it("reports database connectivity securely via /api/health without leaking secrets", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe("VastraFlow ERP");
    expect(body.database.configured).toBe(true);
    expect(body.database.connected).toBe(true);
    expect(JSON.stringify(body)).not.toContain("mongodb");
    expect(JSON.stringify(body)).not.toContain("test-secret-key");

    const originalUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      const unconfiguredRes = await healthGet();
      expect(unconfiguredRes.status).toBe(503);
      const unconfiguredBody = await unconfiguredRes.json();
      expect(unconfiguredBody.ok).toBe(false);
      expect(unconfiguredBody.database).toEqual({
        configured: false,
        connected: false,
      });
    } finally {
      process.env.MONGODB_URI = originalUri;
    }
  });
});
