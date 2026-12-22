import { z } from "zod";

export const SOCIAL_PLATFORM_IDS = ["instagram", "facebook"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORM_IDS)[number];

export type SocialPlatformConfig = {
  id: SocialPlatform;
  label: string;
  /** Soft target shown in the UI and prompt. */
  targetChars: number;
  /** Hard limit validated on both client and server. */
  maxChars: number;
  minHashtags: number;
  maxHashtags: number;
  /** Hard cap on @mentions, or null when unrestricted. */
  maxMentions: number | null;
  /** Whether the user/AI is allowed to write URLs directly in the caption text. */
  allowUrls: boolean;
  /** Whether the real shop URL is appended by code on publish (never invented by AI). */
  appendShopUrl: boolean;
  /** Required ending line enforced for this platform, or null. */
  requiredEnding: string | null;
  /** Platform-specific writing rule injected into AI prompts. */
  promptRule: string;
};

/**
 * Single source of truth for per-platform social caption rules.
 * Add new platforms here so prompts, client UI, server validation, and publishing stay in sync.
 */
export const SOCIAL_PLATFORMS: Record<SocialPlatform, SocialPlatformConfig> = {
  instagram: {
    id: "instagram",
    label: "Instagram",
    targetChars: 400,
    maxChars: 2200,
    minHashtags: 0,
    maxHashtags: 5,
    maxMentions: 20,
    allowUrls: false,
    appendShopUrl: false,
    requiredEnding: "🔗link in bio",
    promptRule:
      "Target under 400 characters (hard max 2,200). Use at most 5 hashtags and at most 20 @mentions. Do NOT include any URL or link. End the caption with \"🔗link in bio\".",
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    targetChars: 500,
    maxChars: 63206,
    minHashtags: 0,
    maxHashtags: 3,
    maxMentions: null,
    allowUrls: false,
    appendShopUrl: true,
    requiredEnding: null,
    promptRule:
      "Target under 500 characters (hard max 63,206). Use 0 to 3 hashtags. Do NOT include any URL or link (the real shop link is inserted automatically by code when publishing).",
  },
};

export const INSTAGRAM_LINK_IN_BIO = SOCIAL_PLATFORMS.instagram.requiredEnding!;

export type SocialCaptionEntry = {
  text: string;
  edited?: boolean;
};

export type SocialCaptions = Partial<Record<SocialPlatform, SocialCaptionEntry>>;

export type SocialListingKind = "product" | "service";

export function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORM_IDS as readonly string[]).includes(value);
}

export function platformConfig(platform: SocialPlatform): SocialPlatformConfig {
  return SOCIAL_PLATFORMS[platform];
}

export function countCaptionChars(text: string): number {
  return text.length;
}

const HASHTAG_RE = /(?:^|[\s\n(\[])#[a-zA-Z0-9_]+/g;
const MENTION_RE = /(?:^|[\s\n(\[])@[a-zA-Z0-9._]+/g;
const URL_RE =
  /(?:https?:\/\/|www\.)\S+|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+\/(?:\S*)|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|co\.ke|ke|co\.uk|uk|org|net|io|shop|store|app|me|info|biz|site|online)\b(?:\/\S*)?/gi;

export function countHashtags(text: string): number {
  const matches = text.match(HASHTAG_RE);
  return matches ? matches.length : 0;
}

export function countMentions(text: string): number {
  const matches = text.match(MENTION_RE);
  return matches ? matches.length : 0;
}

export function findUrls(text: string): string[] {
  const matches = text.match(URL_RE);
  return matches ? matches.map((entry) => entry.trim()) : [];
}

export function stripUrls(text: string): string {
  return text
    .replace(URL_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function trimHashtags(text: string, maxHashtags: number): string {
  if (countHashtags(text) <= maxHashtags) return text;
  let seen = 0;
  return text
    .replace(/(^|[\s\n(\[])(#[a-zA-Z0-9_]+)/g, (match, prefix: string, tag: string) => {
      seen += 1;
      if (seen <= maxHashtags) return `${prefix}${tag}`;
      return "";
    })
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function trimMentions(text: string, maxMentions: number): string {
  if (countMentions(text) <= maxMentions) return text;
  let seen = 0;
  return text
    .replace(/(^|[\s\n(\[])(@[a-zA-Z0-9._]+)/g, (match, prefix: string, mention: string) => {
      seen += 1;
      if (seen <= maxMentions) return `${prefix}${mention}`;
      return "";
    })
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function ensureRequiredEnding(platform: SocialPlatform, text: string): string {
  const ending = SOCIAL_PLATFORMS[platform].requiredEnding;
  const cleaned = text.trim();
  if (!ending || !cleaned) return cleaned;
  // Remove any slightly spaced/trailing duplicate "link in bio" variants at the end.
  const withoutTrailing = cleaned
    .replace(/(?:\s*🔗?\s*link\s+in\s+bio\s*\.?)+$/i, "")
    .trim();
  if (!withoutTrailing) return ending;
  return `${withoutTrailing}\n\n${ending}`;
}

/** Normalizes AI-generated caption text so it obeys platform safety rules (no invented URLs, required ending, caps). */
export function cleanGeneratedCaption(platform: SocialPlatform, raw: string): string {
  const config = SOCIAL_PLATFORMS[platform];
  let next = raw.trim();
  if (!next) return "";
  if (!config.allowUrls) {
    next = stripUrls(next);
  }
  if (config.maxHashtags >= 0) {
    next = trimHashtags(next, config.maxHashtags);
  }
  if (config.maxMentions != null) {
    next = trimMentions(next, config.maxMentions);
  }
  if (config.requiredEnding) {
    next = ensureRequiredEnding(platform, next);
  }
  if (next.length > config.maxChars) {
    if (config.requiredEnding && next.endsWith(config.requiredEnding)) {
      const budget = Math.max(0, config.maxChars - config.requiredEnding.length - 2);
      next = `${next.slice(0, budget).trim()}\n\n${config.requiredEnding}`;
    } else {
      next = next.slice(0, config.maxChars).trim();
    }
  }
  return next;
}

export function normalizeSocialCaptions(raw: unknown): SocialCaptions {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const result: SocialCaptions = {};
  for (const platform of SOCIAL_PLATFORM_IDS) {
    const value = record[platform];
    if (typeof value === "string") {
      if (value.trim()) result[platform] = { text: value, edited: false };
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const entry = value as Record<string, unknown>;
      const text = typeof entry.text === "string" ? entry.text : "";
      const edited = Boolean(entry.edited);
      if (text || edited) result[platform] = { text, edited };
    }
  }
  return result;
}

export function socialCaptionText(captions: SocialCaptions | undefined, platform: SocialPlatform): string {
  return captions?.[platform]?.text ?? "";
}

export function socialCaptionsHaveEdited(
  captions: SocialCaptions | undefined,
  platforms: readonly SocialPlatform[] = SOCIAL_PLATFORM_IDS,
): boolean {
  if (!captions) return false;
  return platforms.some((platform) => Boolean(captions[platform]?.edited && captions[platform]?.text?.trim()));
}

export type SocialCaptionValidation = {
  valid: boolean;
  chars: number;
  targetChars: number;
  maxChars: number;
  hashtags: number;
  maxHashtags: number;
  mentions: number;
  maxMentions: number | null;
  urls: string[];
  overTarget: boolean;
  errors: string[];
};

/**
 * Validates a caption against the single platform config.
 * Used identically on client (live feedback / submit guard) and server (Zod + publish).
 */
export function validateSocialCaption(
  platform: SocialPlatform,
  rawText: string,
  options?: { shopUrl?: string; forPublish?: boolean },
): SocialCaptionValidation {
  const config = SOCIAL_PLATFORMS[platform];
  const text = rawText.trim();
  const shopUrl = options?.shopUrl?.trim() ?? "";
  const effectiveForLength =
    options?.forPublish && config.appendShopUrl && shopUrl && text
      ? `${stripUrls(text)}\n\n${shopUrl}`
      : text;
  const chars = countCaptionChars(effectiveForLength);
  const hashtags = countHashtags(text);
  const mentions = countMentions(text);
  const urls = findUrls(text);
  const foreignUrls = shopUrl ? urls.filter((url) => url !== shopUrl && !shopUrl.startsWith(url)) : urls;
  const errors: string[] = [];

  if (text.length > 0) {
    if (chars > config.maxChars) {
      errors.push(`${config.label} caption is ${chars.toLocaleString()} characters (max ${config.maxChars.toLocaleString()}).`);
    }
    if (hashtags > config.maxHashtags) {
      errors.push(`${config.label} allows at most ${config.maxHashtags} hashtag${config.maxHashtags === 1 ? "" : "s"} (found ${hashtags}).`);
    }
    if (config.maxMentions != null && mentions > config.maxMentions) {
      errors.push(`${config.label} allows at most ${config.maxMentions} mentions (found ${mentions}).`);
    }
    if (!config.allowUrls) {
      const offending = config.appendShopUrl ? foreignUrls : urls;
      if (offending.length > 0) {
        errors.push(
          config.appendShopUrl
            ? `${config.label} adds the real shop link automatically — remove pasted links from the caption.`
            : `${config.label} captions cannot contain URLs or links.`,
        );
      }
    }
    if (options?.forPublish && config.requiredEnding && !text.toLowerCase().endsWith(config.requiredEnding.toLowerCase())) {
      errors.push(`${config.label} caption must end with "${config.requiredEnding}".`);
    }
  }

  return {
    valid: errors.length === 0,
    chars,
    targetChars: config.targetChars,
    maxChars: config.maxChars,
    hashtags,
    maxHashtags: config.maxHashtags,
    mentions,
    maxMentions: config.maxMentions,
    urls,
    overTarget: chars > config.targetChars,
    errors,
  };
}

export const socialCaptionEntrySchema = z.object({
  text: z.string().max(63206).default(""),
  edited: z.boolean().optional(),
});

export const socialCaptionsSchema = z
  .object({
    instagram: socialCaptionEntrySchema.optional(),
    facebook: socialCaptionEntrySchema.optional(),
  })
  .superRefine((value, context) => {
    for (const platform of SOCIAL_PLATFORM_IDS) {
      const text = value[platform]?.text ?? "";
      if (!text.trim()) continue;
      const check = validateSocialCaption(platform, text);
      for (const message of check.errors) {
        context.addIssue({ code: "custom", path: [platform, "text"], message });
      }
    }
  });

export function buildFallbackSocialCaption(
  platform: SocialPlatform,
  input: {
    listingKind: SocialListingKind;
    name: string;
    subtitle?: string;
    description?: string;
    priceMajor?: number | null;
    currency?: string;
  },
): string {
  const action = input.listingKind === "service" ? "view or book" : "view or order";
  const hook = input.name.trim() ? `Meet ${input.name.trim()}.` : input.listingKind === "service" ? "Fresh appointment slot open." : "Just landed in the shop.";
  const summarySource = (input.subtitle?.trim() || input.description?.trim() || "").split(/(?<=[.!?])\s+/)[0] ?? "";
  const summary = summarySource ? summarySource.slice(0, 180) : "";
  const priceMajor = input.priceMajor;
  const showPrice = typeof priceMajor === "number" && Number.isFinite(priceMajor) && priceMajor > 0;
  const priceLine = showPrice
    ? `${input.currency === "GBP" ? "£" : "KES "}${priceMajor.toLocaleString(input.currency === "GBP" ? "en-GB" : "en-KE")}`
    : "";
  const nudge = `Tap through to ${action} in the shop.`;
  const base = [hook, summary, priceLine, nudge].filter(Boolean).join("\n\n");
  return cleanGeneratedCaption(platform, base);
}

/**
 * Produces the exact caption sent to the social platform API on publish.
 * For Facebook, strips any non-shop URLs and always appends the real shopUrl inserted by code.
 * For Instagram, rejects any URLs and requires ending with "🔗link in bio".
 */
export function finalizeCaptionForPublish(
  platform: SocialPlatform,
  rawText: string,
  shopUrl: string,
  fallback?: {
    listingKind: SocialListingKind;
    name: string;
    subtitle?: string;
    description?: string;
    priceMajor?: number | null;
    currency?: string;
  },
): { ok: true; caption: string } | { ok: false; errors: string[] } {
  const config = SOCIAL_PLATFORMS[platform];
  const source = rawText.trim() || (fallback ? buildFallbackSocialCaption(platform, fallback) : "");
  if (!source) {
    return { ok: false, errors: [`Add a ${config.label} caption before publishing.`] };
  }

  if (!config.appendShopUrl) {
    // Validate first before mutating so user-inserted URLs are rejected rather than silently hidden.
    const check = validateSocialCaption(platform, source, { shopUrl, forPublish: true });
    if (!check.valid) return { ok: false, errors: check.errors };
    return { ok: true, caption: source.trim() };
  }

  // Facebook: real shop URL is always inserted by code (never trust AI URLs).
  const check = validateSocialCaption(platform, source, { shopUrl, forPublish: true });
  if (!check.valid) return { ok: false, errors: check.errors };
  const cleaned = stripUrls(source).trim();
  const finalCaption = shopUrl.trim() ? `${cleaned}\n\n${shopUrl.trim()}` : cleaned;
  if (finalCaption.length > config.maxChars) {
    return {
      ok: false,
      errors: [`${config.label} caption is ${finalCaption.length.toLocaleString()} characters with the shop link (max ${config.maxChars.toLocaleString()}).`],
    };
  }
  return { ok: true, caption: finalCaption };
}

export function mergeSocialCaptionsWithoutOverwrite(
  current: SocialCaptions | undefined,
  generated: Partial<Record<SocialPlatform, string>>,
  options?: { overwriteEdited?: boolean; onlyPlatforms?: readonly SocialPlatform[] },
): SocialCaptions {
  const next: SocialCaptions = { ...(current ?? {}) };
  const platforms = options?.onlyPlatforms ?? SOCIAL_PLATFORM_IDS;
  for (const platform of platforms) {
    const incoming = generated[platform];
    if (typeof incoming !== "string" || !incoming.trim()) continue;
    const prev = next[platform];
    if (prev?.edited && prev.text.trim() && !options?.overwriteEdited) {
      continue;
    }
    next[platform] = {
      text: cleanGeneratedCaption(platform, incoming),
      edited: false,
    };
  }
  return next;
}

/** Builds shared AI instructions for generating warm, casual, policy-safe social captions. */
export function buildSocialCaptionPromptRules(
  listingKind: SocialListingKind,
  platforms: readonly SocialPlatform[] = SOCIAL_PLATFORM_IDS,
  options?: { priceMajor?: number | null; currency?: string },
): string {
  const cta = listingKind === "service" ? "view or book" : "view or order";
  const hasPrice = typeof options?.priceMajor === "number" && Number.isFinite(options.priceMajor) && options.priceMajor > 0;
  const currency = options?.currency === "GBP" ? "GBP (£)" : "KES";
  const platformLines = platforms.map((id) => `- ${id} (${SOCIAL_PLATFORMS[id].label}): ${SOCIAL_PLATFORMS[id].promptRule}`);
  return [
    "SOCIAL CAPTIONS RULES:",
    "- Tone: social, warm, and casual — NOT stiff sales copy.",
    `- Structure: open with a short hook line, share what makes the ${listingKind} appealing using only provided facts, then add a clear nudge to ${cta} in the shop.`,
    "- Never invent discounts, stock levels, availability, urgency, guarantees, or unsupported claims.",
    hasPrice
      ? `- Price provided is ${options!.priceMajor} ${currency}. You may mention it casually only if natural; never invent another price.`
      : "- Price is empty or 0: do NOT mention any price or cost at all.",
    "- Never write or invent any URL or web address.",
    ...platformLines,
  ].join("\n");
}
