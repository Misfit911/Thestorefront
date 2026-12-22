"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  SOCIAL_PLATFORM_IDS,
  SOCIAL_PLATFORMS,
  socialCaptionText,
  validateSocialCaption,
  type SocialCaptions,
  type SocialListingKind,
  type SocialPlatform,
} from "@/lib/social-captions";

export type SocialChannelState = {
  provider: string;
  connected: boolean;
};

export type SocialCaptionContext = {
  name: string;
  subtitle?: string;
  description?: string;
  details?: Record<string, string>;
  notes?: string;
  priceMajor?: number | null;
  currency?: string;
  imageKey?: string | null;
};

export function SocialCaptionsSection({
  slug,
  listingKind,
  value,
  onChange,
  onBlur,
  onCommit,
  connectedChannels,
  shopUrlPreview,
  context,
  disabled = false,
}: {
  slug: string;
  listingKind: SocialListingKind;
  value: SocialCaptions;
  onChange: (next: SocialCaptions) => void;
  onBlur?: () => void;
  onCommit?: (next: SocialCaptions) => void;
  connectedChannels: SocialChannelState[];
  shopUrlPreview?: string;
  context: SocialCaptionContext;
  disabled?: boolean;
}) {
  const [regenerating, setRegenerating] = useState<SocialPlatform | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState<SocialPlatform | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [notes, setNotes] = useState<Partial<Record<SocialPlatform, string>>>({});

  const isConnected = (platform: SocialPlatform) =>
    connectedChannels.some((channel) => channel.provider === platform && channel.connected);

  const connectedPlatforms = SOCIAL_PLATFORM_IDS.filter((platform) => isConnected(platform));
  const unconnectedPlatforms = SOCIAL_PLATFORM_IDS.filter((platform) => !isConnected(platform));

  async function runRegenerate(platform: SocialPlatform) {
    setConfirmOverwrite(null);
    setRegenerating(platform);
    setErrors((current) => ({ ...current, [platform]: undefined }));
    setNotes((current) => ({ ...current, [platform]: undefined }));
    try {
      const response = await fetch(`/api/studio/${encodeURIComponent(slug)}/captions/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          listingKind,
          name: context.name,
          subtitle: context.subtitle ?? "",
          description: context.description ?? "",
          details: context.details ?? {},
          notes: context.notes ?? "",
          priceMajor:
            typeof context.priceMajor === "number" && Number.isFinite(context.priceMajor) && context.priceMajor > 0
              ? context.priceMajor
              : null,
          currency: context.currency || "KES",
          platforms: [platform],
          imageKey: context.imageKey || null,
        }),
      });
      const json = (await response.json().catch(() => null)) as {
        captions?: Partial<Record<SocialPlatform, string>>;
        error?: string;
      } | null;
      const generated = json?.captions?.[platform];
      if (!response.ok || !generated) {
        setErrors((current) => ({
          ...current,
          [platform]: json?.error || `Could not regenerate the ${SOCIAL_PLATFORMS[platform].label} caption.`,
        }));
        return;
      }
      const next: SocialCaptions = {
        ...value,
        [platform]: { text: generated, edited: false },
      };
      onChange(next);
      onCommit?.(next);
      setNotes((current) => ({
        ...current,
        [platform]: `Fresh ${SOCIAL_PLATFORMS[platform].label} caption drafted.`,
      }));
    } catch (error) {
      setErrors((current) => ({
        ...current,
        [platform]: error instanceof Error ? error.message : "Could not reach the caption generator.",
      }));
    } finally {
      setRegenerating(null);
    }
  }

  function handleRegenerateClick(platform: SocialPlatform) {
    const existing = value[platform];
    if (existing?.edited && existing.text.trim()) {
      setConfirmOverwrite(platform);
      return;
    }
    void runRegenerate(platform);
  }

  function handleTextChange(platform: SocialPlatform, text: string) {
    setNotes((current) => ({ ...current, [platform]: undefined }));
    const next: SocialCaptions = {
      ...value,
      [platform]: { text, edited: true },
    };
    onChange(next);
  }

  return (
    <section className="space-y-3 border-t border-line pt-4">
      <div>
        <h3 className="text-sm font-semibold">Social captions</h3>
        <p className="text-xs text-muted">
          Warm, casual captions saved separately for each connected social channel.
        </p>
      </div>

      {connectedPlatforms.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
          No social channels connected yet. Connect Instagram or Facebook in Settings to write and publish platform captions.
        </p>
      ) : (
        <div className="space-y-3">
          {connectedPlatforms.map((platform) => {
            const config = SOCIAL_PLATFORMS[platform];
            const entry = value[platform];
            const text = socialCaptionText(value, platform);
            const validation = validateSocialCaption(platform, text, { shopUrl: shopUrlPreview });
            const isEdited = Boolean(entry?.edited && text.trim());
            const isBusy = regenerating === platform;

            return (
              <div key={platform} className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor={`caption-${listingKind}-${platform}`}
                      className="text-sm font-medium"
                    >
                      {config.label}
                    </label>
                    {isEdited ? (
                      <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted">
                        Edited
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={disabled || isBusy}
                    onClick={() => handleRegenerateClick(platform)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`} />
                    {isBusy ? "Regenerating…" : "Regenerate"}
                  </button>
                </div>

                {confirmOverwrite === platform ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
                    <span>Replace your edited {config.label} caption?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="rounded-full border border-line bg-white px-3 py-1 text-xs"
                        onClick={() => setConfirmOverwrite(null)}
                      >
                        Keep mine
                      </button>
                      <button
                        type="button"
                        className="rounded-full bg-ink px-3 py-1 text-xs text-canvas"
                        onClick={() => void runRegenerate(platform)}
                      >
                        Replace
                      </button>
                    </div>
                  </div>
                ) : null}

                <textarea
                  id={`caption-${listingKind}-${platform}`}
                  rows={4}
                  disabled={disabled || isBusy}
                  aria-invalid={!validation.valid}
                  className={`w-full rounded-lg border px-3 py-2 text-sm disabled:opacity-60 ${
                    validation.valid ? "border-line" : "border-sale"
                  }`}
                  value={text}
                  onChange={(event) => handleTextChange(platform, event.target.value)}
                  onBlur={onBlur}
                  placeholder={
                    platform === "instagram"
                      ? `Write a warm caption ending with "${config.requiredEnding}" (no links).`
                      : `Write a warm caption. The real shop link is added automatically when publishing.`
                  }
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={
                      validation.chars > validation.maxChars
                        ? "font-medium text-sale"
                        : validation.overTarget
                        ? "text-amber-700"
                        : "text-muted"
                    }
                  >
                    {validation.chars.toLocaleString()} / {validation.targetChars.toLocaleString()} target (max{" "}
                    {validation.maxChars.toLocaleString()})
                  </span>
                  <span className="text-muted">
                    {validation.hashtags} / {validation.maxHashtags} hashtags
                    {validation.maxMentions != null
                      ? ` · ${validation.mentions} / ${validation.maxMentions} mentions`
                      : ""}
                  </span>
                </div>

                <p className="text-xs text-muted">
                  {config.requiredEnding ? `End with "${config.requiredEnding}". No URLs.` : null}
                  {config.appendShopUrl
                    ? shopUrlPreview
                      ? `Shop link added automatically when publishing: ${shopUrlPreview}`
                      : "The real shop link is added automatically when publishing."
                    : null}
                </p>

                {validation.errors.length > 0 ? (
                  <ul className="space-y-1 text-xs text-sale">
                    {validation.errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                ) : null}
                {errors[platform] ? <p className="text-xs text-sale">{errors[platform]}</p> : null}
                {notes[platform] ? <p className="text-xs text-emerald-700">{notes[platform]}</p> : null}
              </div>
            );
          })}
        </div>
      )}

      {unconnectedPlatforms.length > 0 ? (
        <p className="text-xs text-muted">
          Not connected: {unconnectedPlatforms.map((id) => SOCIAL_PLATFORMS[id].label).join(", ")}. Connect in Settings to enable captions and publishing.
        </p>
      ) : null}
    </section>
  );
}
