import { and, desc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/ai-studio/crypto";
import { db } from "@/lib/db";
import { channelPosts, platformNotices, productImages, products, socialAccounts, storeConnectionRequests, stores } from "@/lib/db/schema";
import { getObject, publicObjectUrl, putPublicObject } from "@/lib/storage";
import { productPath, siteOrigin } from "@/lib/site";
import {
  finalizeCaptionForPublish,
  SOCIAL_PLATFORMS,
  socialCaptionText,
  type SocialCaptions,
  type SocialListingKind,
} from "@/lib/social-captions";

export const CHANNELS = ["instagram", "facebook", "x"] as const;
export type Channel = (typeof CHANNELS)[number];

export async function listChannels(storeId: string) {
  const [rows, storeRows, pendingRows] = await Promise.all([
    db.select().from(socialAccounts).where(eq(socialAccounts.storeId, storeId)),
    db.select().from(stores).where(eq(stores.id, storeId)).limit(1),
    db.select({ provider: storeConnectionRequests.provider }).from(storeConnectionRequests).where(and(eq(storeConnectionRequests.storeId, storeId), eq(storeConnectionRequests.status, "pending"))),
  ]);
  const store = storeRows[0];
  const pending = new Set(pendingRows.map((row) => row.provider));
  const fbReady = Boolean(store?.fbPageId?.trim() && store?.fbAccessCiphertext && store?.fbAccessIv && store?.fbAccessAuthTag);
  const igReady = Boolean(store?.igUserCiphertext && store?.igUserIv && store?.igUserAuthTag && store?.igAccessCiphertext && store?.igAccessIv && store?.igAccessAuthTag);
  return CHANNELS.map((provider) => {
    const row = rows.find((item) => item.provider === provider);
    const connected = row?.status === "connected" || (provider === "facebook" && fbReady) || (provider === "instagram" && row?.status === "connected");
    return {
      provider,
      status: connected ? "connected" : pending.has(provider) ? "requested" : row?.status ?? "disconnected",
      accountName: row?.accountName ?? (provider === "facebook" && fbReady ? "Facebook page" : ""),
      connected,
      requested: pending.has(provider) && !connected,
      connectable: provider === "instagram" || provider === "facebook",
      configured: provider === "instagram" ? igReady : provider === "facebook" ? fbReady : false,
    };
  });
}

export async function recentPosts(storeId: string, query?: { q?: string; provider?: string; status?: string; page?: number; pageSize?: number }) {
  const page = Math.max(1, query?.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, query?.pageSize ?? 20));
  const rows = await db
    .select({
      id: channelPosts.id,
      productId: channelPosts.productId,
      provider: channelPosts.provider,
      status: channelPosts.status,
      detail: channelPosts.detail,
      createdAt: channelPosts.createdAt,
      name: products.name,
      image: productImages.image,
    })
    .from(channelPosts)
    .leftJoin(products, eq(channelPosts.productId, products.id))
    .leftJoin(productImages, eq(productImages.productId, products.id))
    .where(eq(channelPosts.storeId, storeId))
    .orderBy(desc(channelPosts.createdAt));
  const seen = new Set<string>();
  const unique = rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  const q = query?.q?.trim().toLowerCase() ?? "";
  const filtered = unique.filter((row) => {
    if (query?.provider && query.provider !== "all" && row.provider !== query.provider) return false;
    if (query?.status && query.status !== "all" && row.status !== query.status) return false;
    if (q && !`${row.name ?? ""} ${row.detail} ${row.provider}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const start = (page - 1) * pageSize;
  return {
    total: filtered.length,
    page,
    pageSize,
    posts: filtered.slice(start, start + pageSize).map((row) => ({
      id: row.id,
      productId: row.productId,
      productName: row.name ?? "Product",
      image: row.image ?? "",
      provider: row.provider,
      status: row.status,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

async function recordPost(input: { storeId: string; productId: string; provider: string; status: string; detail: string; operationKey?: string }) {
  if (input.operationKey) {
    const [existing] = await db.select().from(channelPosts).where(and(eq(channelPosts.storeId, input.storeId), eq(channelPosts.operationKey, input.operationKey))).limit(1);
    if (existing) {
      if (existing.status === "published" || existing.status === "draft") return existing;
      if (existing.status !== "failed") return existing;
      await db.update(channelPosts).set({ status: input.status, detail: input.detail }).where(eq(channelPosts.id, existing.id));
      return existing;
    }
  }
  await db.insert(channelPosts).values({ id: crypto.randomUUID(), storeId: input.storeId, productId: input.productId, provider: input.provider, status: input.status, detail: input.detail, operationKey: input.operationKey });
}

export async function publishedChannelsForProduct(storeId: string, productId: string): Promise<string[]> {
  const rows = await db
    .select({ provider: channelPosts.provider })
    .from(channelPosts)
    .where(and(eq(channelPosts.storeId, storeId), eq(channelPosts.productId, productId), eq(channelPosts.status, "published")));
  return [...new Set(rows.map((row) => row.provider))];
}

export function sealInstagramUserId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return { igUserCiphertext: "", igUserIv: "", igUserAuthTag: "" };
  const secret = encryptSecret(trimmed);
  return { igUserCiphertext: secret.ciphertext, igUserIv: secret.iv, igUserAuthTag: secret.authTag };
}

export function openInstagramUserId(row: { igUserCiphertext: string; igUserIv: string; igUserAuthTag: string }) {
  if (!row.igUserCiphertext || !row.igUserIv || !row.igUserAuthTag) return "";
  try {
    return decryptSecret({ ciphertext: row.igUserCiphertext, iv: row.igUserIv, authTag: row.igUserAuthTag });
  } catch {
    return "";
  }
}

export function sealSecret(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return { ciphertext: "", iv: "", authTag: "" };
  const secret = encryptSecret(trimmed);
  return { ciphertext: secret.ciphertext, iv: secret.iv, authTag: secret.authTag };
}

export function openSecret(row: { ciphertext: string; iv: string; authTag: string }) {
  if (!row.ciphertext || !row.iv || !row.authTag) return "";
  try {
    return decryptSecret(row);
  } catch {
    return "";
  }
}

async function ensureConnectionRequest(storeId: string, provider: "instagram" | "facebook", store: { companyName: string; socialUrl: string; fbPageLink: string }) {
  const [existing] = await db
    .select({ id: storeConnectionRequests.id, status: storeConnectionRequests.status })
    .from(storeConnectionRequests)
    .where(and(eq(storeConnectionRequests.storeId, storeId), eq(storeConnectionRequests.provider, provider), eq(storeConnectionRequests.status, "pending")))
    .limit(1);
  if (!existing) {
    await db.insert(storeConnectionRequests).values({
      id: crypto.randomUUID(),
      storeId,
      provider,
      instagramLink: store.socialUrl ?? "",
      facebookPageLink: store.fbPageLink ?? "",
      status: "pending",
    });
    await db.insert(platformNotices).values({
      id: crypto.randomUUID(),
      storeId,
      title: `${provider === "instagram" ? "Instagram" : "Facebook"} connection request`,
      body: `${store.companyName} requested ${provider === "instagram" ? "Instagram" : "Facebook"} connection. Instagram link: ${store.socialUrl || "(not set)"}. Facebook page link: ${store.fbPageLink || "(not set)"}.`,
      target: "connection_request",
    });
    try {
      const { sendPush } = await import("@/lib/alerts");
      // push to store (and platform subs receive store-targeted pushes too via sendPush query)
      await sendPush(storeId, {
        title: "Connection request sent",
        body: `Your ${provider === "instagram" ? "Instagram" : "Facebook"} connection request was sent.`,
        url: "/studio/settings",
        storeId,
      });
    } catch { /* best effort */ }
  }
  return { requested: true as const };
}

export async function requestChannelConnection(storeId: string, provider: "instagram" | "facebook") {
  const [store] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) return { error: "This shop could not be found." as const };
  const link = provider === "instagram" ? store.socialUrl.trim() : store.fbPageLink.trim();
  if (!link) {
    return {
      error: provider === "instagram"
        ? "add instagram account link/facebook page link in the business profile in settings then try again"
        : "add instagram account link/facebook page link in the business profile in settings then try again",
      missingLink: true as const,
      provider,
    };
  }
  const credsReady = provider === "instagram"
    ? Boolean(store.igUserCiphertext && store.igUserIv && store.igUserAuthTag && store.igAccessCiphertext && store.igAccessIv && store.igAccessAuthTag)
    : Boolean(store.fbPageId?.trim() && store.fbAccessCiphertext && store.fbAccessIv && store.fbAccessAuthTag);
  if (!credsReady) {
    await ensureConnectionRequest(storeId, provider, { companyName: store.companyName, socialUrl: store.socialUrl, fbPageLink: store.fbPageLink });
    return { requested: true as const, message: "connection request sent" };
  }
  // credentials exist - try to connect/mark connected
  if (provider === "instagram") return connectInstagram(storeId);
  // facebook: mark connected via social_accounts record
  const existing = await db.select({ id: socialAccounts.id }).from(socialAccounts).where(and(eq(socialAccounts.storeId, storeId), eq(socialAccounts.provider, "facebook"))).limit(1);
  const values = { status: "connected", accountName: "Facebook page", externalId: store.fbPageId.trim(), connectedAt: new Date() };
  if (existing[0]) await db.update(socialAccounts).set(values).where(eq(socialAccounts.id, existing[0].id));
  else await db.insert(socialAccounts).values({ id: crypto.randomUUID(), storeId, provider: "facebook", ...values, ciphertext: null, iv: null, authTag: null });
  return { ok: true as const, accountName: "Facebook page" };
}

export async function connectInstagram(storeId: string) {
  const [store] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) return { error: "This shop could not be found." as const };
  const userId = openInstagramUserId(store);
  const storeToken = openSecret({ ciphertext: store.igAccessCiphertext ?? "", iv: store.igAccessIv ?? "", authTag: store.igAccessAuthTag ?? "" });
  if (!userId || !storeToken) {
    if (!store.socialUrl.trim()) {
      return {
        error: "add instagram account link/facebook page link in the business profile in settings then try again" as const,
        missingLink: true as const,
      };
    }
    await ensureConnectionRequest(storeId, "instagram", { companyName: store.companyName, socialUrl: store.socialUrl, fbPageLink: store.fbPageLink });
    return { requested: true as const, message: "connection request sent" };
  }
  const token = storeToken;
  let externalId = userId;
  let accountName = "";
  const lookup = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(externalId)}?fields=id,username&access_token=${encodeURIComponent(token)}`);
  if (lookup.ok) {
    const body = (await lookup.json()) as { id?: string; username?: string };
    externalId = body.id || externalId;
    accountName = body.username ? `@${body.username}` : accountName;
  }
  if (!externalId) return { error: "Instagram did not return an account for this shop's user id." as const };
  const secret = encryptSecret(token);
  const existing = await db
    .select({ id: socialAccounts.id })
    .from(socialAccounts)
    .where(and(eq(socialAccounts.storeId, storeId), eq(socialAccounts.provider, "instagram")))
    .limit(1);
  const values = {
    status: "connected",
    accountName: accountName || "Instagram",
    externalId,
    ciphertext: secret.ciphertext,
    iv: secret.iv,
    authTag: secret.authTag,
    connectedAt: new Date(),
  };
  if (existing[0]) {
    await db.update(socialAccounts).set(values).where(eq(socialAccounts.id, existing[0].id));
  } else {
    await db.insert(socialAccounts).values({ id: crypto.randomUUID(), storeId, provider: "instagram", ...values });
  }
  return { ok: true as const, accountName: values.accountName };
}

function graphMessage(body: { error?: { message?: string; code?: number } }, fallback: string) {
  const message = body.error?.message || fallback;
  if (body.error?.code === 4 || body.error?.code === 17 || body.error?.code === 32 || /rate/i.test(message)) {
    return `Instagram is rate limiting this account. ${message}`;
  }
  return message;
}

async function publicImageUrl(imageKey: string) {
  const object = await getObject(imageKey);
  if (!object) return "";
  const key = `instagram/${imageKey.split("/").pop() || crypto.randomUUID()}`;
  await putPublicObject(key, Buffer.from(object.bytes), object.contentType || "image/webp");
  return publicObjectUrl(key);
}

async function graphPost(path: string, payload: Record<string, unknown>) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await response.json()) as { id?: string; error?: { message?: string; code?: number } };
  if (!response.ok || !body.id) throw new Error(graphMessage(body, "Instagram did not accept the photograph"));
  return body.id;
}

export async function publishInstagram(input: { storeId: string; productId: string; imageKeys: string[]; caption: string; operationKey?: string }) {
  if (input.operationKey) {
    const [existing] = await db.select().from(channelPosts).where(and(eq(channelPosts.storeId, input.storeId), eq(channelPosts.operationKey, input.operationKey))).limit(1);
    if (existing?.status === "published") return { ok: true as const, detail: existing.detail };
    if (existing && existing.status !== "failed") return { ok: false as const, detail: "This publish is already in progress. It was not sent again." };
  }
  const [account] = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.storeId, input.storeId), eq(socialAccounts.provider, "instagram"), eq(socialAccounts.status, "connected")))
    .limit(1);
  const [store] = await db.select().from(stores).where(eq(stores.id, input.storeId)).limit(1);
  const token = account?.ciphertext && account.iv && account.authTag
    ? decryptSecret({ ciphertext: account.ciphertext, iv: account.iv, authTag: account.authTag })
    : openSecret({ ciphertext: store?.igAccessCiphertext ?? "", iv: store?.igAccessIv ?? "", authTag: store?.igAccessAuthTag ?? "" }) || process.env.IG_ACCESS_TOKEN?.trim() || "";
  const externalId = account?.externalId || openInstagramUserId(store ?? { igUserCiphertext: "", igUserIv: "", igUserAuthTag: "" });
  if (!token || !externalId) {
    return { skipped: true as const };
  }
  try {
    const urls = (await Promise.all(input.imageKeys.map((key) => publicImageUrl(key)))).filter(Boolean);
    if (urls.length === 0) return { ok: false as const, detail: "Instagram needs a public photograph." };
    const caption = input.caption.slice(0, 2200);
    const creationId = urls.length === 1
      ? await graphPost(`${externalId}/media`, { image_url: urls[0], caption, access_token: token })
      : await graphPost(`${externalId}/media`, {
          media_type: "CAROUSEL",
          children: (await Promise.all(urls.map((url) => graphPost(`${externalId}/media`, { image_url: url, is_carousel_item: true, access_token: token })))).join(","),
          caption,
          access_token: token,
        });
    const mediaId = await graphPost(`${externalId}/media_publish`, { creation_id: creationId, access_token: token });
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "published", detail: mediaId, operationKey: input.operationKey });
    return { ok: true as const, detail: "Posted to Instagram." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Instagram could not be reached";
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "failed", detail, operationKey: input.operationKey });
    return { ok: false as const, detail };
  }
}

export async function publishFacebook(input: { storeId: string; productId: string; imageKeys: string[]; caption: string; operationKey?: string }) {
  if (input.operationKey) {
    const [existing] = await db.select().from(channelPosts).where(and(eq(channelPosts.storeId, input.storeId), eq(channelPosts.operationKey, input.operationKey))).limit(1);
    if (existing?.status === "published") return { ok: true as const, detail: existing.detail };
    if (existing && existing.status !== "failed") return { ok: false as const, detail: "This publish is already in progress. It was not sent again." };
  }
  const [store] = await db.select().from(stores).where(eq(stores.id, input.storeId)).limit(1);
  const token = openSecret({ ciphertext: store?.fbAccessCiphertext ?? "", iv: store?.fbAccessIv ?? "", authTag: store?.fbAccessAuthTag ?? "" });
  const pageId = store?.fbPageId?.trim() ?? "";
  if (!token || !pageId) return { skipped: true as const };
  try {
    const urls = (await Promise.all(input.imageKeys.map((key) => publicImageUrl(key)))).filter(Boolean);
    if (urls.length === 0) return { ok: false as const, detail: "Facebook needs a public photograph." };
    let postId = "";
    const fbCaption = input.caption.slice(0, SOCIAL_PLATFORMS.facebook.maxChars);
    if (urls.length === 1) {
      postId = await graphPost(`${pageId}/photos`, { url: urls[0], caption: fbCaption, access_token: token });
    } else {
      const attached = await Promise.all(urls.map(async (url) => ({ media_fbid: await graphPost(`${pageId}/photos`, { url, published: false, access_token: token }) })));
      postId = await graphPost(`${pageId}/feed`, { message: fbCaption, attached_media: attached, access_token: token });
    }
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "facebook", status: "published", detail: postId, operationKey: input.operationKey });
    return { ok: true as const, detail: "Posted to Facebook." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Facebook could not be reached";
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "facebook", status: "failed", detail, operationKey: input.operationKey });
    return { ok: false as const, detail };
  }
}

export async function recordWebsitePost(storeId: string, productId: string, status: "published" | "draft" | "failed", detail = "", operationKey?: string) {
  await recordPost({ storeId, productId, provider: "website", status, detail, operationKey });
}

const CHANNEL_LABEL: Record<string, string> = {
  website: "Website",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
};

export type PublishChannelResult = {
  channel: string;
  provider: string;
  ok: boolean;
  skipped?: boolean;
  detail: string;
};

export async function publishSavedProduct(input: {
  storeId: string;
  slug: string;
  productId: string;
  listingKind?: SocialListingKind;
  active?: boolean;
  currency?: string;
  name: string;
  subtitle: string;
  description: string;
  priceKes: number;
  marketing: string;
  socialCaptions?: SocialCaptions;
  imageKeys: string[];
  channel: "website" | "instagram" | "facebook" | "x" | "all";
  retryChannels?: string[];
  confirmRepost?: boolean;
  operationKey: string;
}): Promise<{
  active: boolean;
  results: PublishChannelResult[];
  alreadyPublishedChannels?: string[];
  needsRepostConfirm?: boolean;
}> {
  const [channels, alreadyPublished] = await Promise.all([
    listChannels(input.storeId),
    publishedChannelsForProduct(input.storeId, input.productId),
  ]);
  const connected = channels.filter((item) => item.connected).map((item) => item.provider);
  const retrySet =
    input.retryChannels && input.retryChannels.length > 0
      ? new Set(input.retryChannels.map((item) => item.toLowerCase()))
      : null;

  const targetWebsite =
    retrySet
      ? retrySet.has("website") || retrySet.has("shop")
      : input.channel === "website" || input.channel === "all";
  const rawSocials: ("instagram" | "facebook" | "x")[] = retrySet
    ? (["instagram", "facebook", "x"] as const).filter((provider) => retrySet.has(provider))
    : input.channel === "all"
    ? ["instagram", "facebook"]
    : input.channel === "website"
    ? []
    : [input.channel];

  const isLiveAfterWebsite = targetWebsite || input.active === true;

  // Enforce "social posts need the item live in the shop, so publish there first".
  if (!isLiveAfterWebsite && rawSocials.length > 0) {
    return {
      active: false,
      alreadyPublishedChannels: alreadyPublished,
      results: rawSocials.map((provider) => ({
        channel: CHANNEL_LABEL[provider] ?? provider,
        provider,
        ok: false,
        detail: "Publish this item to the shop first before posting to social channels.",
      })),
    };
  }

  // Warn before reposting to social channels that already have a published post.
  const repostTargets = rawSocials.filter(
    (provider) => connected.includes(provider) && alreadyPublished.includes(provider),
  );
  if (repostTargets.length > 0 && !input.confirmRepost && !retrySet) {
    return {
      active: Boolean(input.active),
      needsRepostConfirm: true,
      alreadyPublishedChannels: repostTargets,
      results: [],
    };
  }

  const results: PublishChannelResult[] = [];
  if (targetWebsite) {
    await recordWebsitePost(
      input.storeId,
      input.productId,
      "published",
      "Published on the shop.",
      `website:${input.operationKey}`,
    );
    results.push({ channel: "Website", provider: "website", ok: true, detail: "Published on the shop." });
  }

  const listingKind: SocialListingKind = input.listingKind === "service" ? "service" : "product";
  const shopUrl = `${siteOrigin()}${productPath(input.slug, input.productId)}`;
  const fallback = {
    listingKind,
    name: input.name,
    subtitle: input.subtitle,
    description: input.description,
    priceMajor: input.priceKes > 0 ? input.priceKes : null,
    currency: input.currency || "KES",
  };

  for (const provider of rawSocials) {
    const label = CHANNEL_LABEL[provider] ?? provider;
    if (!connected.includes(provider) && (provider === "instagram" || provider === "facebook")) {
      results.push({
        channel: label,
        provider,
        ok: false,
        skipped: true,
        detail: `${label} was skipped because it is not connected.`,
      });
      continue;
    }

    if (provider === "instagram" || provider === "facebook") {
      if (input.imageKeys.length === 0) {
        results.push({
          channel: label,
          provider,
          ok: false,
          skipped: input.channel === "all",
          detail: `${label} needs an image before posting.`,
        });
        continue;
      }

      const rawCaption = socialCaptionText(input.socialCaptions, provider);
      const finalized = finalizeCaptionForPublish(provider, rawCaption, shopUrl, fallback);
      if (!finalized.ok) {
        const detail = finalized.errors.join(" ");
        await recordPost({
          storeId: input.storeId,
          productId: input.productId,
          provider,
          status: "failed",
          detail,
          operationKey: `${provider}:${input.operationKey}`,
        });
        results.push({ channel: label, provider, ok: false, detail });
        continue;
      }

      const posted =
        provider === "instagram"
          ? await publishInstagram({
              storeId: input.storeId,
              productId: input.productId,
              imageKeys: input.imageKeys,
              caption: finalized.caption,
              operationKey: `instagram:${input.operationKey}`,
            })
          : await publishFacebook({
              storeId: input.storeId,
              productId: input.productId,
              imageKeys: input.imageKeys,
              caption: finalized.caption,
              operationKey: `facebook:${input.operationKey}`,
            });

      const ok = "ok" in posted && posted.ok === true;
      const skipped = "skipped" in posted && posted.skipped === true;
      const detail =
        "detail" in posted && posted.detail
          ? posted.detail
          : ok
          ? `Posted to ${label}.`
          : skipped
          ? `${label} is not connected.`
          : `${label} could not be posted.`;
      results.push({ channel: label, provider, ok, ...(skipped ? { skipped: true } : {}), detail });
      continue;
    }

    await recordPost({
      storeId: input.storeId,
      productId: input.productId,
      provider,
      status: "failed",
      detail: `${label} posting is not available yet.`,
      operationKey: `${provider}:${input.operationKey}`,
    });
    results.push({ channel: label, provider, ok: false, detail: `${label} posting is not available yet.` });
  }

  const nextPublished = await publishedChannelsForProduct(input.storeId, input.productId);
  return { active: isLiveAfterWebsite, results, alreadyPublishedChannels: nextPublished };
}
