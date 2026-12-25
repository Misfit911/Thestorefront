export type StudioLogContext = {
  scope: string;
  slug?: string;
  storeId?: string;
  detail?: string;
  digest?: string;
};

type PgLikeError = {
  name?: string;
  message?: string;
  code?: string;
  severity?: string;
  cause?: unknown;
  digest?: string;
};

function unwrapError(error: unknown): PgLikeError {
  if (!error || typeof error !== "object") {
    return { message: typeof error === "string" ? error : "Unknown error" };
  }
  return error as PgLikeError;
}

function readCode(error: unknown): string {
  const err = unwrapError(error);
  if (typeof err.code === "string" && err.code) return err.code;
  if (err.cause && typeof err.cause === "object") {
    const cause = err.cause as PgLikeError;
    if (typeof cause.code === "string" && cause.code) return cause.code;
  }
  return "";
}

function readMessage(error: unknown): string {
  const err = unwrapError(error);
  const direct = typeof err.message === "string" ? err.message : "";
  if (direct) return direct;
  if (err.cause && typeof err.cause === "object") {
    const cause = err.cause as PgLikeError;
    if (typeof cause.message === "string" && cause.message) return cause.message;
  }
  return "Unknown error";
}

function redactSecrets(text: string): string {
  return text
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted-db-url]")
    .replace(/(password|secret|token|key)=([^\s&"']+)/gi, "$1=[redacted]")
    .slice(0, 400);
}

export function isDatabaseAvailabilityError(error: unknown): boolean {
  const code = readCode(error);
  const message = readMessage(error);
  const causeMessage =
    error && typeof error === "object" && "cause" in error
      ? readMessage((error as { cause?: unknown }).cause)
      : "";
  const combined = `${message} ${causeMessage}`;
  return (
    /^(08|53|57P)/.test(code) ||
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
    /connection terminated|timeout expired|could not connect|server closed the connection|too many clients|remaining connection slots|connection pool|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(
      combined,
    )
  );
}

export function isSchemaError(error: unknown): boolean {
  const code = readCode(error);
  return code === "42P01" || code === "42703" || code === "42883";
}

export function logStudioError(context: StudioLogContext, error: unknown): void {
  const err = unwrapError(error);
  const code = readCode(error);
  const isDbAvailability = isDatabaseAvailabilityError(error);
  const schemaMismatch = isSchemaError(error);
  const payload = {
    level: "error",
    ts: new Date().toISOString(),
    scope: context.scope,
    ...(context.slug ? { slug: context.slug } : {}),
    ...(context.storeId ? { storeId: context.storeId } : {}),
    ...(context.detail ? { detail: context.detail } : {}),
    ...(context.digest || err.digest ? { digest: context.digest || err.digest } : {}),
    errorName: err.name || "Error",
    ...(code ? { code } : {}),
    isDbAvailability,
    ...(schemaMismatch ? { schemaMismatch: true } : {}),
    message: redactSecrets(readMessage(error)),
  };
  console.error(JSON.stringify(payload));
}

export function toIsoTimestamp(value: Date | string | null | undefined, fallback = new Date()): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallback.toISOString() : value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback.toISOString();
}

export function safeStudioErrorResponse(error: unknown, scope: string, context: Omit<StudioLogContext, "scope"> = {}) {
  logStudioError({ scope, ...context }, error);
  if (isDatabaseAvailabilityError(error)) {
    return Response.json(
      { error: "Studio is temporarily unavailable. Please try again." },
      { status: 503, headers: { "Retry-After": "10", "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    { error: "Could not load Studio data right now." },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
