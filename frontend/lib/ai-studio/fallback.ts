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

  constructor(category: ProviderFailure, message: string) {
    super(message);
    this.name = "ProviderRequestError";
    this.category = category;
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

export function providerFailureMessage(category: ProviderFailure) {
  if (category === "invalid_credentials") return "The provider rejected the key.";
  if (category === "quota") return "The provider quota is exhausted.";
  if (category === "timeout") return "The provider timed out.";
  if (category === "unavailable") return "The provider is unavailable.";
  if (category === "rate_limited") return "The provider is rate limiting requests.";
  if (category === "invalid_input") return "The provider rejected the request.";
  if (category === "malformed") return "The provider returned an unusable response.";
  return "The provider could not be reached.";
}
