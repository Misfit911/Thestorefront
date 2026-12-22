"use client";

import { useState } from "react";
import type { SocialListingKind } from "@/lib/social-captions";

export type ChannelPublishResult = {
  channel: string;
  provider?: string;
  ok: boolean;
  skipped?: boolean;
  detail: string;
};

export type PublishTarget = "website" | "instagram" | "facebook" | "all";

export function PublishActionsPanel({
  listingKind,
  hasId,
  isLive,
  hasImage,
  instagramConnected,
  facebookConnected,
  publishedChannels,
  saving,
  publishing,
  deleting = false,
  results,
  pendingRepost,
  onSave,
  onPublish,
  onConfirmRepost,
  onCancelRepost,
  onRetryFailed,
  onDelete,
  onCancel,
}: {
  listingKind: SocialListingKind;
  hasId: boolean;
  isLive: boolean;
  hasImage: boolean;
  instagramConnected: boolean;
  facebookConnected: boolean;
  publishedChannels: string[];
  saving: boolean;
  publishing: string | null;
  deleting?: boolean;
  results: ChannelPublishResult[];
  pendingRepost: { channel: PublishTarget; alreadyPublished: string[] } | null;
  onSave: () => void;
  onPublish: (channel: PublishTarget) => void;
  onConfirmRepost: () => void;
  onCancelRepost: () => void;
  onRetryFailed: (providers: string[]) => void;
  onDelete: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const busy = saving || publishing !== null || deleting;
  const igDisabledReason = !instagramConnected
    ? "Connect Instagram in Settings"
    : !isLive
    ? "Publish to the shop first"
    : !hasImage
    ? "Add an image first"
    : undefined;
  const fbDisabledReason = !facebookConnected
    ? "Connect Facebook in Settings"
    : !isLive
    ? "Publish to the shop first"
    : undefined;

  const failedProviders = results
    .filter((item) => !item.ok && !item.skipped)
    .map((item) => (item.provider || item.channel).toLowerCase())
    .map((name) => (name === "shop" ? "website" : name))
    .filter((name, index, list) => list.indexOf(name) === index);

  const alreadyPublishedSocials = publishedChannels.filter((ch) => ch === "instagram" || ch === "facebook");
  const deleteLabel = listingKind === "service" ? "Delete service" : "Delete product";

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Save and publish</p>
        <span className="text-xs text-muted">
          {isLive ? "Live in shop" : "Draft (not live in shop)"}
          {alreadyPublishedSocials.length > 0
            ? ` · Posted to ${alreadyPublishedSocials.map((ch) => (ch === "instagram" ? "Instagram" : "Facebook")).join(", ")}`
            : ""}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          className="h-11 rounded-full bg-ink px-4 text-sm text-canvas disabled:opacity-40"
          type="button"
          disabled={busy}
          onClick={onSave}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40"
          type="button"
          disabled={busy}
          onClick={() => onPublish("website")}
        >
          {publishing === "website" ? "Publishing…" : "Publish shop"}
        </button>
        <button
          className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40"
          type="button"
          disabled={busy || Boolean(igDisabledReason)}
          title={igDisabledReason}
          onClick={() => onPublish("instagram")}
        >
          {publishing === "instagram" ? "Publishing…" : "Instagram"}
        </button>
        <button
          className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40"
          type="button"
          disabled={busy || Boolean(fbDisabledReason)}
          title={fbDisabledReason}
          onClick={() => onPublish("facebook")}
        >
          {publishing === "facebook" ? "Publishing…" : "Facebook"}
        </button>
        <button
          className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40"
          type="button"
          disabled={busy}
          onClick={() => onPublish("all")}
        >
          {publishing === "all" ? "Publishing…" : "All"}
        </button>
        {onCancel ? (
          <button
            className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        ) : null}
      </div>

      <p className="text-xs text-muted">
        Save changes never publishes. Publish shop makes this {listingKind} live. Social posts require the {listingKind} to be live in the shop first. “All” publishes to the shop first, then connected social channels.
      </p>

      {igDisabledReason || fbDisabledReason ? (
        <div className="space-y-0.5 text-xs text-muted">
          {igDisabledReason ? <p>Instagram: {igDisabledReason}</p> : null}
          {fbDisabledReason ? <p>Facebook: {fbDisabledReason}</p> : null}
        </div>
      ) : null}

      {pendingRepost ? (
        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          <p className="font-medium text-ink">
            This {listingKind} was already posted to{" "}
            {pendingRepost.alreadyPublished
              .map((ch) => (ch === "instagram" ? "Instagram" : ch === "facebook" ? "Facebook" : ch))
              .join(" and ")}
            . Post again?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full border border-line bg-white px-3 py-1.5 text-xs"
              onClick={onCancelRepost}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded-full bg-ink px-3 py-1.5 text-xs text-canvas"
              disabled={busy}
              onClick={onConfirmRepost}
            >
              Repost
            </button>
          </div>
        </div>
      ) : null}

      {results.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-line bg-canvas p-3 text-xs">
          <ul className="space-y-1">
            {results.map((item, idx) => (
              <li
                key={`${item.provider || item.channel}-${idx}`}
                className={
                  item.ok
                    ? "text-emerald-700"
                    : item.skipped
                    ? "text-muted"
                    : "text-sale"
                }
              >
                <span className="font-medium">{item.channel}:</span>{" "}
                {item.ok ? "Success" : item.skipped ? "Skipped" : "Failed"} — {item.detail}
              </li>
            ))}
          </ul>
          {failedProviders.length > 0 ? (
            <button
              type="button"
              disabled={busy}
              className="rounded-full border border-ink bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
              onClick={() => onRetryFailed(failedProviders)}
            >
              {publishing === "retry" ? "Retrying…" : `Retry failed (${failedProviders.join(", ")})`}
            </button>
          ) : null}
        </div>
      ) : null}

      {hasId ? (
        confirmDelete ? (
          <div className="space-y-2 rounded-xl border border-sale/40 bg-sale/5 p-3 text-xs">
            <p className="font-medium text-ink">
              {listingKind === "service"
                ? "Delete this service? Existing booking orders are kept intact. Any posts already published on social media are not deleted."
                : "Delete this product? Any posts already published on social media are not deleted."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={deleting}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-xs"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                className="rounded-full bg-sale px-3 py-1.5 text-xs text-white disabled:opacity-40"
                onClick={() => void onDelete()}
              >
                {deleting ? "Deleting…" : deleteLabel}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            className="text-sm text-sale underline disabled:opacity-40"
            onClick={() => setConfirmDelete(true)}
          >
            {deleteLabel}
          </button>
        )
      ) : null}
    </div>
  );
}
