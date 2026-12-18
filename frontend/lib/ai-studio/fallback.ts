export const PROVIDER_FAILURES = [
  "timeout",
  "unavailable",
  "rate_limited",
  "invalid_credentials",
  "quota",
  "invalid_input",
  "malformed",
  "unknown",
] as const;

export type ProviderFailure = (typeof PROVIDER_FAILURES)[number];

export class ProviderRequestError extends Error {
  category: ProviderFailure;
  retryAfterMs?: number;

  constructor(category: ProviderFailure, message: string, retryAfterMs?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.category = category;
    this.retryAfterMs = retryAfterMs;
  }
}

export function classifyProviderStatus(status: number, body = "") {
  if (status === 401 || status === 403) {
    if (/quota|insufficient_quota|billing|exceeded your current quota/i.test(body)) return "quota" as const;
    return "invalid_credentials" as const;
  }
  if (status === 429) {
    if (/quota|insufficient_quota|billing/i.test(body)) return "quota" as const;
    return "rate_limited" as const;
  }
  if (status === 408 || status === 504) return "timeout" as const;
  if (status >= 500) return "unavailable" as const;
  if (status === 400 || status === 422) return "invalid_input" as const;
  return "unknown" as const;
}

export function classifyProviderException(error: unknown): ProviderFailure {
  if (error instanceof ProviderRequestError) return error.category;
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  if (name === "TimeoutError" || name === "AbortError" || /timeout|timed out/i.test(message)) return "timeout";
  return "unknown";
}

export function fallbackAllowed(_category: ProviderFailure) {
  return true;
}

export type ChainProvider = { id: string; enabled: boolean; isDefault: boolean; isFallback: boolean; hasKey: boolean };

/**
 * The provider chain: the requested provider first, then the first backup,
 * then every other enabled provider with a key.
 */
export function providerSequence<T extends ChainProvider>(providers: T[], requestedProviderId: string | null): T[] {
  const primary =
    providers.find((provider) => provider.id === requestedProviderId) ??
    providers.find((provider) => provider.enabled && provider.isDefault && provider.hasKey);
  if (!primary) return [];
  const backups = providers
    .filter((provider) => provider.enabled && provider.hasKey && provider.id !== primary.id)
    .sort((a, b) => Number(b.isFallback) - Number(a.isFallback));
  return [primary, ...backups];
}

export function providerFailureMessage(category: ProviderFailure | string) {
  if (category === "invalid_credentials") return "The provider rejected the key.";
  if (category === "quota") return "The provider quota is exhausted.";
  if (category === "timeout") return "The provider timed out.";
  if (category === "unavailable") return "The provider is unavailable.";
  if (category === "rate_limited") return "The provider is rate limiting requests.";
  if (category === "invalid_input") return "The provider rejected the request.";
  if (category === "malformed") return "The provider returned an unusable response.";
  if (category === "cancelled") return "Generation was stopped so this product could be generated again.";
  return "The provider could not be reached.";
}

/** Backoff schedule for transient Gemini Flex capacity/rate-limit errors. */
export const FLEX_RETRY_DELAYS_MS = [2_000, 5_000, 12_000] as const;

/** Only these categories are eligible for a same-provider retry. */
export function retryableFailure(category: ProviderFailure): boolean {
  return category === "timeout" || category === "unavailable" || category === "rate_limited";
}

/** Best-effort Retry-After extraction. The Google SDK's ApiError exposes no headers,
 * so this mainly benefits OpenAI-compatible providers and future SDK versions. */
export function retryAfterMsFromError(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as {
    headers?: unknown;
    response?: { headers?: unknown };
    cause?: unknown;
  };
  const sources: unknown[] = [record.headers, record.response?.headers];
  if (record.cause && typeof record.cause === "object") {
    const cause = record.cause as { headers?: unknown; response?: { headers?: unknown } };
    sources.push(cause.headers, cause.response?.headers);
  }
  for (const source of sources) {
    if (!source) continue;
    let raw: string | null | undefined;
    if (typeof (source as Headers).get === "function") raw = (source as Headers).get("retry-after");
    else if (typeof source === "object") {
      const entries = source as Record<string, unknown>;
      const value = entries["retry-after"] ?? entries["Retry-After"] ?? entries["RETRY-AFTER"];
      if (typeof value === "string" || typeof value === "number") raw = String(value);
    }
    if (raw == null || raw === "") continue;
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const at = Date.parse(raw);
    if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  }
  return undefined;
}

export type RetryEvent = {
  attempt: number;
  provider: string;
  category: ProviderFailure;
  delayMs?: number;
  final: boolean;
};

const MIN_RETRY_ATTEMPT_MS = 10_000;

function jitteredDelay(base: number) {
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

/**
 * Retry transient provider failures with exponential backoff and jitter.
 * Non-retryable categories (including generic "unknown" and quota exhaustion)
 * are thrown immediately. A deadline and budget keep retries inside the
 * remaining execution window.
 */
export async function withProviderRetry<T>(options: {
  provider: string;
  task: () => Promise<T>;
  categoryOf: (error: unknown) => ProviderFailure;
  delays?: readonly number[];
  budgetMs?: number;
  deadlineAt?: number;
  sleep?: (ms: number) => Promise<void>;
  onEvent?: (event: RetryEvent) => void;
  /** Refreshes the job lease. May throw (for example when the lease was lost); that error is not retried. */
  heartbeat?: () => Promise<void>;
}): Promise<T> {
  const delays = options.delays ?? FLEX_RETRY_DELAYS_MS;
  const budgetMs = options.budgetMs ?? 60_000;
  const startedAt = Date.now();
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    // Outside the try: a lost lease must propagate, not be classified as a provider failure.
    await options.heartbeat?.();
    try {
      return await options.task();
    } catch (error) {
      lastError = error;
      const category = options.categoryOf(error);
      const baseDelay = delays[attempt];
      const canRetry = retryableFailure(category) && baseDelay !== undefined;
      const retryAfter = error instanceof ProviderRequestError ? error.retryAfterMs : undefined;
      const delayMs = canRetry ? Math.max(jitteredDelay(baseDelay), retryAfter ?? 0) : undefined;

      if (canRetry && delayMs !== undefined) {
        const remainingBudget = budgetMs - (Date.now() - startedAt) - delayMs;
        const remainingDeadline = (options.deadlineAt ?? Number.POSITIVE_INFINITY) - Date.now() - delayMs;
        if (remainingBudget >= MIN_RETRY_ATTEMPT_MS && remainingDeadline >= MIN_RETRY_ATTEMPT_MS) {
          options.onEvent?.({ attempt: attempt + 1, provider: options.provider, category, delayMs, final: false });
          await options.heartbeat?.(); // before the backoff
          await sleep(delayMs);
          continue; // the next iteration heartbeats again, which covers "after the backoff"
        }
      }

      options.onEvent?.({ attempt: attempt + 1, provider: options.provider, category, final: true });
      throw error;
    }
  }
  throw lastError;
}
