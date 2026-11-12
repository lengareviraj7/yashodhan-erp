import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { dbConnect, withTransaction } from "../src/lib/db";
import { User, hashPassword } from "../src/models/User";
import { ShopSettings } from "../src/models/ShopSettings";
import { recordAuditLog } from "../src/models/AuditLog";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadLocalEnv();
  await dbConnect();

  const username = (process.env.INITIAL_ADMIN_USERNAME || "admin").toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const name = process.env.INITIAL_ADMIN_NAME || "Administrator";

  if (!password || password.length < 8) {
    console.error(
      "INITIAL_ADMIN_PASSWORD must be set (min 8 chars) in environment or .env.local."
    );
    process.exit(1);
  }

  await withTransaction(async (session) => {
    const count = await User.countDocuments().session(session);
    if (count > 0) {
      console.log("Users already exist; skipping bootstrap.");
      return;
    }

    const passwordHash = await hashPassword(password);
    const [user] = await User.create(
      [
        {
          username,
          name,
          passwordHash,
          role: "ADMIN",
          isActive: true,
        },
      ],
      { session }
    );

    await ShopSettings.findOneAndUpdate(
      { key: "DEFAULT" },
      { $setOnInsert: { key: "DEFAULT", companyName: "Yashodhan Garments" } },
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
        summary: `CLI seeded administrator ${user.username}`,
      },
      session
    );

    console.log(`Seeded ADMIN user: ${user.username}`);
  });

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
