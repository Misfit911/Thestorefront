import { and, desc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/ai-studio/crypto";
import { db } from "@/lib/db";
import { channelPosts, platformNotices, productImages, products, socialAccounts, stores } from "@/lib/db/schema";
import { getObject, publicObjectUrl, putPublicObject } from "@/lib/storage";
import { siteOrigin } from "@/lib/site";

export const CHANNELS = ["instagram", "facebook", "x"] as const;
export type Channel = (typeof CHANNELS)[number];

export async function listChannels(storeId: string) {
  const rows = await db.select().from(socialAccounts).where(eq(socialAccounts.storeId, storeId));
  return CHANNELS.map((provider) => {
    const row = rows.find((item) => item.provider === provider);
    return {
      provider,
      status: row?.status ?? "disconnected",
      accountName: row?.accountName ?? "",
      connected: row?.status === "connected",
      connectable: provider === "instagram",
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

export async function connectInstagram(storeId: string) {
  const [store] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) return { error: "This shop could not be found." as const };
  const userId = openInstagramUserId(store);
  if (!userId) {
    const [existing] = await db
      .select({ id: platformNotices.id })
      .from(platformNotices)
      .where(and(eq(platformNotices.storeId, storeId), eq(platformNotices.target, "instagram")))
      .limit(1);
    if (!existing) {
      await db.insert(platformNotices).values({
        id: crypto.randomUUID(),
        storeId,
        title: "Instagram connection",
        body: `${store.companyName} asked to connect Instagram. Add its Instagram user id on the Stores tab.`,
        target: "instagram",
      });
    }
    return { requested: true as const, message: "This shop has no Instagram user id yet. The platform studio has been asked to add one." };
  }
  const token = process.env.IG_ACCESS_TOKEN?.trim();
  if (!token) return { error: "Add IG_ACCESS_TOKEN for this server before connecting Instagram." as const };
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
  if (!account?.ciphertext || !account.iv || !account.authTag || !account.externalId) {
    return { skipped: true as const };
  }
  const token = decryptSecret({ ciphertext: account.ciphertext, iv: account.iv, authTag: account.authTag });
  try {
    const urls = (await Promise.all(input.imageKeys.map((key) => publicImageUrl(key)))).filter(Boolean);
    if (urls.length === 0) return { ok: false as const, detail: "Instagram needs a public photograph." };
    const caption = input.caption.slice(0, 2200);
    const creationId = urls.length === 1
      ? await graphPost(`${account.externalId}/media`, { image_url: urls[0], caption, access_token: token })
      : await graphPost(`${account.externalId}/media`, {
          media_type: "CAROUSEL",
          children: (await Promise.all(urls.map((url) => graphPost(`${account.externalId}/media`, { image_url: url, is_carousel_item: true, access_token: token })))).join(","),
          caption,
          access_token: token,
        });
    const mediaId = await graphPost(`${account.externalId}/media_publish`, { creation_id: creationId, access_token: token });
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "published", detail: mediaId, operationKey: input.operationKey });
    return { ok: true as const, detail: "Posted to Instagram." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Instagram could not be reached";
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "failed", detail, operationKey: input.operationKey });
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

export async function publishSavedProduct(input: {
  storeId: string;
  slug: string;
  productId: string;
  name: string;
  subtitle: string;
  description: string;
  priceKes: number;
  marketing: string;
  imageKeys: string[];
  channel: "website" | "instagram" | "facebook" | "x" | "all";
  operationKey: string;
}) {
  const connected = (await listChannels(input.storeId)).filter((item) => item.connected).map((item) => item.provider);
  const website = input.channel === "website" || input.channel === "all";
  const socials = input.channel === "all" ? connected : input.channel === "website" ? [] : [input.channel];
  const results: { channel: string; ok: boolean; detail: string }[] = [];
  if (website) {
    await recordWebsitePost(input.storeId, input.productId, "published", "Published on the shop.", `website:${input.operationKey}`);
    results.push({ channel: "Website", ok: true, detail: "Published on the shop." });
  }
  const captionBase = input.marketing.trim() || [input.name, input.subtitle, input.description, `KES ${input.priceKes.toLocaleString("en-KE")}`].filter(Boolean).join("\n\n");
  const caption = `${captionBase}\n\n${siteOrigin()}/${input.slug}/p/${input.productId}`;
  for (const provider of socials) {
    const label = CHANNEL_LABEL[provider] ?? provider;
    if (provider === "instagram") {
      const posted = input.imageKeys.length
        ? await publishInstagram({ storeId: input.storeId, productId: input.productId, imageKeys: input.imageKeys, caption, operationKey: `instagram:${input.operationKey}` })
        : { ok: false as const, detail: "Instagram needs a photograph." };
      const ok = "ok" in posted && posted.ok === true;
      const detail = "detail" in posted && posted.detail ? posted.detail : ok ? "Posted to Instagram." : "skipped" in posted ? "Instagram is not connected." : "Instagram could not be posted.";
      results.push({ channel: "Instagram", ok, detail });
      continue;
    }
    await recordPost({ storeId: input.storeId, productId: input.productId, provider, status: "failed", detail: `${label} posting is not available yet.`, operationKey: `${provider}:${input.operationKey}` });
    results.push({ channel: label, ok: false, detail: `${label} posting is not available yet.` });
  }
  return { active: website, results };
}
