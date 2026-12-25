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

function parsePoolMax(raw: string | undefined, fallback: number) {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(20, parsed);
}

function isPooledHost(connectionString: string) {
  try {
    const url = new URL(connectionString);
    return /-pooler\b/i.test(url.hostname) || url.port === "6543";
  } catch {
    return false;
  }
}

function isReadOnlyQuery(sql: string) {
  const cleaned = sql
    .replace(/^\s*(?:--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*/g, "")
    .replace(/'(?:''|[^'])*'/g, "''")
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
    /connection terminated|timeout expired|could not connect|server closed the connection|too many clients|remaining connection slots/i.test(
      message,
    )
  );
}

const poolMax = parsePoolMax(process.env.DB_POOL_MAX, 5);

const primaryUrl = primaryConnectionString();
let primaryPool: Pool;
if (globalForDb.primaryPool) {
  primaryPool = globalForDb.primaryPool;
} else if (primaryUrl) {
  primaryPool = new Pool({
    connectionString: primaryUrl,
    ssl: { rejectUnauthorized: false },
    // Balanced default for concurrent Studio requests while staying safely
    // within Supabase Session mode limits (override via DB_POOL_MAX for port 6543).
    max: poolMax,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  primaryPool.on("error", (error) => {
    console.error(
      JSON.stringify({
        level: "error",
        ts: new Date().toISOString(),
        scope: "db.primary_pool",
        code: (error as { code?: string }).code ?? "",
        message: error.message.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted-db-url]").slice(0, 300),
      }),
    );
  });
} else {
  console.warn(
    "[AI Studio] Database not connected (SUPABASE_DB_CONNECTION_STRING not set) — using mock pool",
  );
  primaryPool = createMockPool();
}

const fallbackUrl = fallbackConnectionString();
let fallbackPool = globalForDb.fallbackPool;
if (!fallbackPool && fallbackUrl) {
  const pooled = isPooledHost(fallbackUrl);
  fallbackPool = new Pool({
    connectionString: fallbackUrl,
    // PgBouncer/Neon transaction poolers reject startup `options`.
    ...(pooled ? {} : { options: "-c default_transaction_read_only=on" }),
    max: Math.min(poolMax, 4),
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  fallbackPool.on("error", (error) => {
    console.error(
      JSON.stringify({
        level: "error",
        ts: new Date().toISOString(),
        scope: "db.fallback_pool",
        code: (error as { code?: string }).code ?? "",
        message: error.message.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted-db-url]").slice(0, 300),
      }),
    );
  });
}

// Transparent read-only failover: writes always go to Supabase only.
// Reads retry on Neon if Supabase is unavailable.
export const pool: Pool =
  globalForDb.pool ??
  new Proxy(primaryPool, {
    get(target, prop) {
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
                JSON.stringify({
                  level: "warn",
                  ts: new Date().toISOString(),
                  scope: "db.failover",
                  message: "Primary database unavailable; serving read from fallback pool",
                }),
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