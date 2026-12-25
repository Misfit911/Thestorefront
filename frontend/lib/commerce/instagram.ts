import { and, asc, desc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { decryptSecret, encryptSecret } from "@/lib/ai-studio/crypto";
import { logStudioError, toIsoTimestamp } from "@/lib/commerce/errors";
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

const RECENT_POSTS_LIMIT = 200;

export async function recentPosts(storeId: string, query?: { q?: string; provider?: string; status?: string; page?: number; pageSize?: number }) {
  const page = Number.isFinite(query?.page) ? Math.max(1, Math.trunc(query?.page ?? 1)) : 1;
  const pageSize = Number.isFinite(query?.pageSize) ? Math.min(48, Math.max(1, Math.trunc(query?.pageSize ?? 20))) : 20;
  const conditions = [eq(channelPosts.storeId, storeId)];
  if (query?.provider && query.provider !== "all") {
    conditions.push(eq(channelPosts.provider, query.provider));
  }
  if (query?.status && query.status !== "all") {
    conditions.push(eq(channelPosts.status, query.status));
  }
  const rows = await db
    .select({
      id: channelPosts.id,
      productId: channelPosts.productId,
      provider: channelPosts.provider,
      status: channelPosts.status,
      detail: channelPosts.detail,
      createdAt: channelPosts.createdAt,
      name: products.name,
    })
    .from(channelPosts)
    .leftJoin(products, eq(channelPosts.productId, products.id))
    .where(and(...conditions))
    .orderBy(desc(channelPosts.createdAt))
    .limit(RECENT_POSTS_LIMIT);

  const q = query?.q?.trim().toLowerCase() ?? "";
  const filtered = rows.filter((row) => {
    if (q && !`${row.name ?? ""} ${row.detail ?? ""} ${row.provider ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const start = (page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  const productIds = [...new Set(slice.map((row) => row.productId).filter((id): id is string => typeof id === "string" && id.length > 0))];
  const imageByProduct = new Map<string, string>();
  if (productIds.length > 0) {
    const images = await db
      .select({ productId: productImages.productId, image: productImages.image, sort: productImages.sort })
      .from(productImages)
      .where(inArray(productImages.productId, productIds))
      .orderBy(asc(productImages.sort));
    for (const img of images) {
      if (!imageByProduct.has(img.productId) && img.image) {
        imageByProduct.set(img.productId, img.image);
      }
    }
  }

  return {
    total: filtered.length,
    page,
    pageSize,
    posts: slice.map((row) => ({
      id: row.id,
      productId: row.productId,
      productName: row.name ?? "Product",
      image: row.productId ? imageByProduct.get(row.productId) ?? "" : "",
      provider: row.provider,
      status: row.status,
      detail: row.detail ?? "",
      createdAt: toIsoTimestamp(row.createdAt),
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

const IG_MIN_ASPECT = 0.8; // 4:5 portrait
const IG_MAX_ASPECT = 1.91; // 1.91:1 landscape
const IG_MAX_EDGE = 1440;
const IG_MAX_BYTES = 8 * 1024 * 1024;
const GRAPH_TIMEOUT_MS = 20_000;

type GraphErrorBody = {
  id?: string;
  status_code?: string;
  status?: string;
  error?: { message?: string; code?: number; error_subcode?: number };
};

class GraphApiError extends Error {
  code?: number;
  subcode?: number;
  constructor(message: string, code?: number, subcode?: number) {
    super(message);
    this.name = "GraphApiError";
    this.code = code;
    this.subcode = subcode;
  }
}

function isMediaNotReadyError(error: unknown): boolean {
  if (error instanceof GraphApiError) {
    if (error.code === 9007 || error.subcode === 2207027) return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /media id is not available|media is not ready/i.test(message);
}

function graphMessage(body: GraphErrorBody, fallback: string) {
  const message = body.error?.message || fallback;
  if (body.error?.code === 4 || body.error?.code === 17 || body.error?.code === 32 || /rate/i.test(message)) {
    return `Instagram is rate limiting this account. ${message}`;
  }
  return message;
}

async function parseGraphJson(response: Response): Promise<GraphErrorBody> {
  const text = await response.text().catch(() => "");
  if (!text) return {};
  try {
    return JSON.parse(text) as GraphErrorBody;
  } catch {
    return { error: { message: `Invalid response from Meta (HTTP ${response.status}).` } };
  }
}

/**
 * Converts any input image (including WebP/PNG) into a baseline sRGB JPEG
 * compatible with Instagram Graph API feed constraints (4:5 to 1.91:1, < 8 MB).
 */
export async function prepareInstagramJpeg(input: Buffer): Promise<Buffer> {
  const oriented = await sharp(input, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .toBuffer({ resolveWithObject: true });

  const srcWidth = oriented.info.width || 1080;
  const srcHeight = oriented.info.height || 1080;
  const aspect = srcWidth / srcHeight;

  let targetWidth = srcWidth;
  let targetHeight = srcHeight;
  let needsPad = false;

  if (aspect < IG_MIN_ASPECT) {
    targetWidth = Math.ceil(srcHeight * IG_MIN_ASPECT);
    needsPad = true;
  } else if (aspect > IG_MAX_ASPECT) {
    targetHeight = Math.ceil(srcWidth / IG_MAX_ASPECT);
    needsPad = true;
  }

  const scale = Math.min(1, IG_MAX_EDGE / Math.max(targetWidth, targetHeight));
  const outWidth = Math.max(1, Math.round(targetWidth * scale));
  const outHeight = Math.max(1, Math.round(targetHeight * scale));

  const render = async (w: number, h: number, quality: number) => {
    let pipeline = sharp(oriented.data).toColorspace("srgb");
    if (needsPad) {
      pipeline = pipeline.resize({
        width: w,
        height: h,
        fit: "contain",
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      });
    } else if (w < srcWidth || h < srcHeight) {
      pipeline = pipeline.resize({ width: w, height: h, fit: "inside", withoutEnlargement: true });
    }
    return pipeline
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality, progressive: false, chromaSubsampling: "4:2:0" })
      .toBuffer();
  };

  let output = await render(outWidth, outHeight, 88);
  if (output.length > IG_MAX_BYTES) {
    const fallbackScale = Math.min(1, 1080 / Math.max(targetWidth, targetHeight));
    output = await render(
      Math.max(1, Math.round(targetWidth * fallbackScale)),
      Math.max(1, Math.round(targetHeight * fallbackScale)),
      78,
    );
  }
  return output;
}

async function publicImageUrl(imageKey: string) {
  const object = await getObject(imageKey);
  if (!object) return "";
  const key = `instagram/${imageKey.split("/").pop() || crypto.randomUUID()}`;
  await putPublicObject(key, Buffer.from(object.bytes), object.contentType || "image/webp");
  return publicObjectUrl(key);
}

async function publicInstagramImageUrl(imageKey: string) {
  const object = await getObject(imageKey);
  if (!object) return "";
  const jpeg = await prepareInstagramJpeg(Buffer.from(object.bytes));
  const rawName = (imageKey.split("/").pop() || crypto.randomUUID()).replace(/\.[^.]+$/, "") || crypto.randomUUID();
  const key = `instagram/${rawName}.jpg`;
  await putPublicObject(key, jpeg, "image/jpeg");
  return publicObjectUrl(key);
}

async function graphPost(path: string, payload: Record<string, unknown>, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(`https://graph.facebook.com/v21.0/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const body = await parseGraphJson(response);
  if (!response.ok || !body.id) {
    throw new GraphApiError(
      graphMessage(body, "Instagram did not accept the photograph"),
      body.error?.code,
      body.error?.error_subcode,
    );
  }
  return body.id;
}

async function graphGet(pathWithQuery: string, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(`https://graph.facebook.com/v21.0/${pathWithQuery}`, {
    method: "GET",
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const body = await parseGraphJson(response);
  if (!response.ok) {
    throw new GraphApiError(
      graphMessage(body, "Instagram could not report media processing status"),
      body.error?.code,
      body.error?.error_subcode,
    );
  }
  return body;
}

function defaultSleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export async function waitForInstagramContainerReady(
  creationId: string,
  token: string,
  options?: {
    maxWaitMs?: number;
    delaysMs?: number[];
    fetchImpl?: typeof fetch;
    sleepImpl?: (ms: number) => Promise<void>;
  },
): Promise<void> {
  const maxWaitMs = options?.maxWaitMs ?? 36_000;
  const delays = options?.delaysMs ?? [2_000, 3_000, 4_000, 5_000];
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleepImpl = options?.sleepImpl ?? defaultSleep;
  const startedAt = Date.now();
  let attempt = 0;

  while (true) {
    const body = await graphGet(
      `${encodeURIComponent(creationId)}?fields=status_code,status&access_token=${encodeURIComponent(token)}`,
      fetchImpl,
    );
    const statusCode = (body.status_code ?? "").toUpperCase();
    if (statusCode === "FINISHED" || statusCode === "PUBLISHED") {
      return;
    }
    if (statusCode === "ERROR" || statusCode === "EXPIRED") {
      const reason = body.status || (statusCode === "EXPIRED" ? "Media container expired." : "Instagram failed to process the image.");
      throw new Error(`Instagram media processing failed (${statusCode}): ${reason}`);
    }

    const elapsed = Date.now() - startedAt;
    const delay = delays[Math.min(attempt, delays.length - 1)] ?? 3_000;
    if (elapsed + delay > maxWaitMs) {
      throw new Error("Instagram is still processing this image. Please try publishing again in a moment.");
    }
    attempt += 1;
    await sleepImpl(delay);
  }
}

export async function publishInstagramMediaWithRetry(
  externalId: string,
  creationId: string,
  token: string,
  options?: {
    retries?: number;
    delaysMs?: number[];
    fetchImpl?: typeof fetch;
    sleepImpl?: (ms: number) => Promise<void>;
  },
): Promise<string> {
  const retries = options?.retries ?? 2;
  const delays = options?.delaysMs ?? [2_000, 3_500];
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleepImpl = options?.sleepImpl ?? defaultSleep;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await graphPost(
        `${externalId}/media_publish`,
        { creation_id: creationId, access_token: token },
        fetchImpl,
      );
    } catch (error) {
      if (attempt < retries && isMediaNotReadyError(error)) {
        const delay = delays[Math.min(attempt, delays.length - 1)] ?? 2_000;
        await sleepImpl(delay);
        continue;
      }
      throw error;
    }
  }
  throw new Error("Instagram media was not ready to publish.");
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
    const urls = (await Promise.all(input.imageKeys.map((key) => publicInstagramImageUrl(key)))).filter(Boolean);
    if (urls.length === 0) return { ok: false as const, detail: "Instagram needs a public photograph." };
    const caption = input.caption.slice(0, 2200);
    let creationId = "";
    if (urls.length === 1) {
      creationId = await graphPost(`${externalId}/media`, { image_url: urls[0], caption, access_token: token });
      await waitForInstagramContainerReady(creationId, token);
    } else {
      const childIds = await Promise.all(
        urls.map((url) => graphPost(`${externalId}/media`, { image_url: url, is_carousel_item: true, access_token: token })),
      );
      await Promise.all(childIds.map((childId) => waitForInstagramContainerReady(childId, token, { maxWaitMs: 24_000 })));
      creationId = await graphPost(`${externalId}/media`, {
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption,
        access_token: token,
      });
      await waitForInstagramContainerReady(creationId, token, { maxWaitMs: 24_000 });
    }
    const mediaId = await publishInstagramMediaWithRetry(externalId, creationId, token);
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "published", detail: mediaId, operationKey: input.operationKey });
    return { ok: true as const, detail: "Posted to Instagram." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Instagram could not be reached";
    logStudioError(
      { scope: "studio.instagram.publish", storeId: input.storeId, detail: `productId=${input.productId}` },
      error,
    );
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
