import { desc, eq } from "drizzle-orm";
import { toIsoTimestamp } from "@/lib/commerce/errors";
import { db } from "@/lib/db";
import { aiGenerationJobs, aiProductLinks, channelPosts, productImages, products } from "@/lib/db/schema";

export type ActivityRow = {
  id: string;
  productName: string;
  image: string;
  type: string;
  status: string;
  detail: string;
  createdAt: string;
};

export async function listActivity(storeId: string, query?: { q?: string; type?: string; status?: string; from?: string; to?: string; page?: number; pageSize?: number }) {
  const [jobs, posts] = await Promise.all([
    db
      .select({
        id: aiGenerationJobs.id,
        status: aiGenerationJobs.status,
        detail: aiGenerationJobs.errorMessage,
        createdAt: aiGenerationJobs.createdAt,
        name: products.name,
        image: productImages.image,
      })
      .from(aiGenerationJobs)
      .leftJoin(aiProductLinks, eq(aiProductLinks.jobId, aiGenerationJobs.id))
      .leftJoin(products, eq(products.id, aiProductLinks.productId))
      .leftJoin(productImages, eq(productImages.productId, products.id))
      .where(eq(aiGenerationJobs.storeId, storeId))
      .orderBy(desc(aiGenerationJobs.createdAt))
      .limit(200),
    db
      .select({
        id: channelPosts.id,
        status: channelPosts.status,
        detail: channelPosts.detail,
        provider: channelPosts.provider,
        createdAt: channelPosts.createdAt,
        name: products.name,
        image: productImages.image,
      })
      .from(channelPosts)
      .leftJoin(products, eq(channelPosts.productId, products.id))
      .leftJoin(productImages, eq(productImages.productId, products.id))
      .where(eq(channelPosts.storeId, storeId))
      .orderBy(desc(channelPosts.createdAt))
      .limit(200),
  ]);
  const seen = new Set<string>();
  const rows: ActivityRow[] = [];
  for (const job of jobs) {
    if (seen.has(job.id)) continue;
    seen.add(job.id);
    rows.push({
      id: job.id,
      productName: job.name ?? "Generated product",
      image: job.image ?? "",
      type: "generation",
      status: job.status,
      detail: job.detail || `Generated content for ${job.name ?? "a product"}`,
      createdAt: toIsoTimestamp(job.createdAt),
    });
  }
  for (const post of posts) {
    if (seen.has(`post:${post.id}`)) continue;
    seen.add(`post:${post.id}`);
    rows.push({
      id: post.id,
      productName: post.name ?? "Product",
      image: post.image ?? "",
      type: post.provider,
      status: post.status,
      detail: post.detail || `${post.provider} ${post.status}`,
      createdAt: toIsoTimestamp(post.createdAt),
    });
  }
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const q = query?.q?.trim().toLowerCase() ?? "";
  const from = query?.from ? new Date(query.from) : null;
  const to = query?.to ? new Date(query.to) : null;
  const filtered = rows.filter((row) => {
    if (query?.type && query.type !== "all" && row.type !== query.type) return false;
    if (query?.status && query.status !== "all" && row.status !== query.status) return false;
    if (q && !`${row.productName} ${row.detail} ${row.type}`.toLowerCase().includes(q)) return false;
    const time = new Date(row.createdAt);
    if (from && !Number.isNaN(from.getTime()) && time < from) return false;
    if (to && !Number.isNaN(to.getTime()) && time > to) return false;
    return true;
  });
  const page = Math.max(1, query?.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, query?.pageSize ?? 12));
  const start = (page - 1) * pageSize;
  return { total: filtered.length, page, pageSize, rows: filtered.slice(start, start + pageSize) };
}
