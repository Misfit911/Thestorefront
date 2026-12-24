import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { config } from "dotenv";
import * as schema from "@/lib/db/schema";

if (!process.env.SUPABASE_DB_CONNECTION_STRING) {
  config({ path: ".env.local" });
}

const globalForDb = globalThis as unknown as {
  primaryPool?: Pool;
  fallbackPool?: Pool;
  pool?: Pool;
  lastFallbackLog?: number;
};

function primaryConnectionString() {
  const raw = process.env.SUPABASE_DB_CONNECTION_STRING;
  return raw ? raw : null;
}

function createMockPool(): Pool {
  const emptyResult = {
    rows: [],
    rowCount: 0,
    command: "SELECT",
    oid: 0,
    fields: [],
  } as unknown as QueryResult<QueryResultRow>;
  const mockClient = {
    query: async () => emptyResult,
    release: () => {},
    on: () => mockClient,
    off: () => mockClient,
    removeListener: () => mockClient,
  };
  const mockPool = {
    totalCount: 0,
    idleCount: 0,
    waitingCount: 0,
    query: (...args: unknown[]) => {
      const maybeCb = args[args.length - 1];
      if (typeof maybeCb === "function") {
        (maybeCb as (err: null, res: QueryResult<QueryResultRow>) => void)(null, emptyResult);
        return undefined;
      }
      return Promise.resolve(emptyResult);
    },
    connect: async () => mockClient,
    end: async () => {},
    on: () => mockPool,
    off: () => mockPool,
    removeListener: () => mockPool,
  };
  return mockPool as unknown as Pool;
}

function fallbackConnectionString() {
  const raw = process.env.NEON_DATABASE_URL;
  if (!raw) return null;
  // Neon's connection string uses sslmode=require + channel_binding=require;
  // node-postgres understands verify-full and ignores channel_binding.
  try {
    const url = new URL(raw);
    url.searchParams.set("sslmode", "verify-full");
    url.searchParams.delete("channel_binding");
    url.searchParams.delete("uselibpqcompat");
    return url.toString();
  } catch {
    return raw;
  }
}

function isReadOnlyQuery(sql: string) {
  const cleaned = sql
    .replace(/^\s*(?:--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*/g, "")
    .trim();
  if (!/^(select|with|show|explain|values|table)\b/i.test(cleaned)) return false;
  // Reject locking reads and data-modifying CTEs.
  if (/\b(insert|update|delete|merge)\b/i.test(cleaned)) return false;
  if (/\bfor\s+(update|share|no\s+key\s+update|key\s+share)\b/i.test(cleaned)) return false;
  return true;
}

function isAvailabilityError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string; severity?: string };
  const code = err.code ?? "";
  const message = err.message ?? "";
  return (
    /^(08|53|57P)/.test(code) || // connection, resource, shutdown classes
    [
      "ECONNREFUSED",
      "ECONNRESET",
      "ENOTFOUND",
      "EAI_AGAIN",
      "ETIMEDOUT",
      "EPIPE",
      "EHOSTUNREACH",
      "ENETUNREACH",
    ].includes(code) ||
    /connection terminated|timeout expired|could not connect|server closed the connection/i.test(
      message,
    )
  );
}

const primaryUrl = primaryConnectionString();
let primaryPool: Pool;
if (globalForDb.primaryPool) {
  primaryPool = globalForDb.primaryPool;
} else if (primaryUrl) {
  primaryPool = new Pool({
    connectionString: primaryUrl,
    ssl: { rejectUnauthorized: false },
    // Keep the pool small and release idle clients quickly to avoid exhausting
    // Supabase Session mode (pool_size: 15). For runtime traffic, prefer the
    // Supabase Transaction pooler connection string (port 6543) over port 5432.
    max: 2,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
} else {
  console.warn(
    "[AI Studio] Database not connected (SUPABASE_DB_CONNECTION_STRING not set) — using mock pool",
  );
  primaryPool = createMockPool();
}

const fallbackUrl = fallbackConnectionString();
const fallbackPool =
  globalForDb.fallbackPool ??
  (fallbackUrl
    ? new Pool({
        connectionString: fallbackUrl,
        // Hard guard: even if a write somehow reaches the fallback pool, Neon rejects it.
        options: "-c default_transaction_read_only=on",
        max: 2,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 10_000,
        allowExitOnIdle: true,
      })
    : undefined);

// Transparent read-only failover: writes always go to Supabase only.
// Reads retry on Neon if Supabase is unavailable.
export const pool: Pool =
  globalForDb.pool ??
  new Proxy(primaryPool, {
    get(target, prop, receiver) {
      if (prop === "query") {
        return function query(...args: unknown[]): Promise<QueryResult<QueryResultRow>> {
          const first = args[0] as string | { text?: string } | undefined;
          const text = typeof first === "string" ? first : first?.text ?? "";
          const runPrimary = () =>
            Reflect.apply(target.query, target, args) as Promise<QueryResult<QueryResultRow>>;
          if (!fallbackPool || !isReadOnlyQuery(text)) return runPrimary();
          return runPrimary().catch((error) => {
            if (!isAvailabilityError(error)) throw error;
            const now = Date.now();
            if (!globalForDb.lastFallbackLog || now - globalForDb.lastFallbackLog > 60_000) {
              globalForDb.lastFallbackLog = now;
              console.warn(
                "[db] Supabase unavailable; serving read from Neon (read-only fallback):",
                (error as Error).message,
              );
            }
            return Reflect.apply(fallbackPool.query, fallbackPool, args) as Promise<
              QueryResult<QueryResultRow>
            >;
          });
        };
      }
      if (prop === "end") {
        return async (...args: Parameters<Pool["end"]>) => {
          await target.end(...args);
          if (fallbackPool) await fallbackPool.end();
        };
      }
      return Reflect.get(target, prop, target);
    },
  }) as Pool;

globalForDb.primaryPool = primaryPool;
globalForDb.fallbackPool = fallbackPool;
globalForDb.pool = pool;

export const db = drizzle(pool, { schema });