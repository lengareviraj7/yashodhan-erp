import mongoose from "mongoose";

declare global {
  var __mongooseCache:
    | {
        conn: typeof mongoose | null;
        promise: Promise<typeof mongoose> | null;
      }
    | undefined;
}

const cached = globalThis.__mongooseCache ?? { conn: null, promise: null };
globalThis.__mongooseCache = cached;

export async function dbConnect(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not configured. Please add your MongoDB Atlas connection string to .env.local."
    );
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => m)
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export async function withTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  await dbConnect();
  const session = await mongoose.startSession();
  let result!: T;
  try {
    try {
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } catch (txError: unknown) {
      const msg = txError instanceof Error ? txError.message : String(txError);
      const codeName =
        typeof txError === "object" && txError !== null && "codeName" in txError
          ? (txError as { codeName?: string }).codeName
          : undefined;

      if (
        msg.includes("replica set member or mongos") ||
        msg.includes("transactions are not supported") ||
        codeName === "IllegalOperation"
      ) {
        // Fall back to direct non-transactional execution for standalone MongoDB (e.g. local dev)
        await session.endSession();
        const fallbackSession = await mongoose.startSession();
        try {
          result = await work(fallbackSession);
          return result;
        } finally {
          await fallbackSession.endSession();
        }
      }
      throw txError;
    }
  } finally {
    if (!session.hasEnded) {
      await session.endSession();
    }
  }
}

export async function pingDatabase(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
}> {
  if (!process.env.MONGODB_URI) {
    return { configured: false, connected: false };
  }
  const start = Date.now();
  try {
    await dbConnect();
    const admin = mongoose.connection.db?.admin();
    if (admin) {
      await admin.ping();
    }
    return {
      configured: true,
      connected: mongoose.connection.readyState === 1,
      latencyMs: Date.now() - start,
    };
  } catch {
    return { configured: true, connected: false };
  }
}
