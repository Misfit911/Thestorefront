import { and, desc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/ai-studio/crypto";
import { db } from "@/lib/db";
import { channelPosts, productImages, products, socialAccounts } from "@/lib/db/schema";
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

export async function connectInstagram(storeId: string) {
  const token = process.env.IG_ACCESS_TOKEN?.trim();
  if (!token) return { error: "Add IG_ACCESS_TOKEN for this server before connecting Instagram." as const };
  const userId = process.env.IG_USER_ID?.trim();
  let externalId = userId ?? "";
  let accountName = "";
  const lookup = externalId
    ? await fetch(`https://graph.facebook.com/v21.0/${externalId}?fields=id,username&access_token=${encodeURIComponent(token)}`)
    : await fetch(`https://graph.facebook.com/v21.0/me?fields=id,username&access_token=${encodeURIComponent(token)}`);
  if (lookup.ok) {
    const body = (await lookup.json()) as { id?: string; username?: string };
    externalId = body.id || externalId;
    accountName = body.username ? `@${body.username}` : accountName;
  }
  if (!externalId) return { error: "Instagram did not return an account id. Set IG_USER_ID as well as the access token." as const };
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

export async function publishInstagram(input: { storeId: string; productId: string; imageKey: string; caption: string; operationKey?: string }) {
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
  const imageUrl = `${siteOrigin()}/api/media/${input.imageKey.split("/").map(encodeURIComponent).join("/")}`;
  try {
    const container = await fetch(`https://graph.facebook.com/v21.0/${account.externalId}/media`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ image_url: imageUrl, caption: input.caption.slice(0, 2200), access_token: token }),
    });
    const created = (await container.json()) as { id?: string; error?: { message?: string } };
    if (!container.ok || !created.id) {
      const detail = created.error?.message || "Instagram did not accept the photograph";
      await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "failed", detail, operationKey: input.operationKey });
      return { ok: false as const, detail };
    }
    const published = await fetch(`https://graph.facebook.com/v21.0/${account.externalId}/media_publish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ creation_id: created.id, access_token: token }),
    });
    const result = (await published.json()) as { id?: string; error?: { message?: string } };
    if (!published.ok || !result.id) {
      const detail = result.error?.message || "Instagram did not publish the post";
      await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "failed", detail, operationKey: input.operationKey });
      return { ok: false as const, detail };
    }
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "published", detail: result.id, operationKey: input.operationKey });
    return { ok: true as const };
  } catch {
    await recordPost({ storeId: input.storeId, productId: input.productId, provider: "instagram", status: "failed", detail: "Instagram could not be reached", operationKey: input.operationKey });
    return { ok: false as const, detail: "Instagram could not be reached" };
  }
}

export async function recordWebsitePost(storeId: string, productId: string, status: "published" | "draft" | "failed", detail = "", operationKey?: string) {
  await recordPost({ storeId, productId, provider: "website", status, detail, operationKey });
}
