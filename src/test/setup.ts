import { beforeAll, afterAll, beforeEach } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import path from "node:path";
import fs from "node:fs";

const tmpDir = path.resolve(process.cwd(), ".tmp-mongo");
if (!fs.existsSync(tmpDir)) {
  fs.mkdirSync(tmpDir, { recursive: true });
}
process.env.MONGOMS_SYSTEM_TMP_DIR = tmpDir;

let replSet: MongoMemoryReplSet | null = null;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replSet.getUri("yashodhan_test");
  process.env.MONGODB_URI = uri;
  process.env.AUTH_SECRET = "test-secret-key-for-vitest-integration-32bytes";

  if (globalThis.__mongooseCache) {
    globalThis.__mongooseCache.conn = null;
    globalThis.__mongooseCache.promise = null;
  }
  await mongoose.connect(uri);
}, 120000);

beforeEach(async () => {
  const db = mongoose.connection.db;
  if (!db) return;
  const collections = await db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
  }
});
