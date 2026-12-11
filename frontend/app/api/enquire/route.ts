import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { products, serviceEnquiries, stores } from "@/lib/db/schema";
import { sendEnquiryEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { absoluteUrl, productPath } from "@/lib/site";
import { CUSTOMS_SLUG } from "@/lib/stores";

export const runtime = "nodejs";

const bodySchema = z.object({
  storeSlug: z.string().trim().min(2).max(40),
  productId: z.string().trim().min(1).max(80),
  message: z.string().trim().min(2, "Write a short message").max(2000),
  fullName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(200).optional(),
  fields: z.record(z.string().trim().max(2000)).optional(),
});

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`enquire:${ip}`, 5, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many enquiries. Try again shortly." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the message" }, { status: 400 });
  }
  const [store] = await db.select().from(stores).where(eq(stores.slug, parsed.data.storeSlug)).limit(1);
  const [product] = await db.select().from(products).where(eq(products.id, parsed.data.productId)).limit(1);
  if (!store || !product) return Response.json({ error: "This product is no longer available" }, { status: 404 });
  if (store.slug !== CUSTOMS_SLUG && product.storeId !== store.id) {
    return Response.json({ error: "This product is no longer available" }, { status: 404 });
  }
  const [owner] = await db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
  if (product.listingKind === "service") {
    if (!parsed.data.fullName || !parsed.data.phone) {
      return Response.json({ error: "Name and phone: enter both" }, { status: 400 });
    }
    await db.insert(serviceEnquiries).values({
      id: crypto.randomUUID(),
      storeId: product.storeId,
      productId: product.id,
      serviceName: product.name,
      fullName: parsed.data.fullName,
      phone: parsed.data.phone,
      email: parsed.data.email ?? "",
      fields: parsed.data.fields ?? {},
    });
  }
  await sendEnquiryEmail({
    productName: product.name,
    productUrl: absoluteUrl(productPath(store.slug, product.id)),
    storeName: owner?.companyName ?? store.companyName,
    message: parsed.data.message,
  });
  return Response.json({ ok: true });
}
