import { revalidatePath, revalidateTag } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { requireCommerce, canPublish } from "@/lib/commerce/access";
import { publishSavedProduct } from "@/lib/commerce/instagram";
import { listStudioProducts } from "@/lib/commerce/product-list";
import { withIdempotency } from "@/lib/commerce/idempotency";
import { db } from "@/lib/db";
import { deleteProduct, ensureCategory, setProductActive, setVariantQuantity, upsertProduct, StoreEditError } from "@/lib/db/mutations";
import { productColors, productDepartments, productImages, productInventory, productSizes, products } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";
import { putObject, storageConfigured } from "@/lib/storage";
import { CUSTOMS_SLUG } from "@/lib/stores";
import { productInputSchema } from "@/lib/validators";
import { shillingsFromCents } from "@/lib/money";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (id) {
    const [product] = await db.select().from(products).where(and(eq(products.id, id), eq(products.storeId, access.store.id))).limit(1);
    if (!product) return Response.json({ error: "Product was not found" }, { status: 404 });
    const [colors, sizes, stock, images, departments] = await Promise.all([
      db.select().from(productColors).where(eq(productColors.productId, id)).orderBy(asc(productColors.sort)),
      db.select().from(productSizes).where(eq(productSizes.productId, id)).orderBy(asc(productSizes.sort)),
      db.select().from(productInventory).where(eq(productInventory.productId, id)),
      db.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.sort)),
      db.select().from(productDepartments).where(eq(productDepartments.productId, id)),
    ]);
    return Response.json({ product, colors, sizes, stock, images, departments, industry: access.store.industry });
  }
  const list = await listStudioProducts(access.store.id, {
    q: url.searchParams.get("q") ?? "",
    status: url.searchParams.get("status") ?? "all",
    page: Number(url.searchParams.get("page") || 1),
    pageSize: Number(url.searchParams.get("pageSize") || 20),
    sort: url.searchParams.get("sort") ?? "updated",
  });
  return Response.json(list);
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  if (!canPublish(access.gate.staff.role)) return Response.json({ error: "Only an owner or administrator can change products." }, { status: 403 });
  if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    return storeProductPhoto(request);
  }
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    id?: string;
    active?: boolean;
    colorName?: string;
    sizeLabel?: string;
    quantity?: number;
    expected?: number;
    idempotencyKey?: string;
    product?: unknown;
    channel?: string;
  } | null;
  if (!body?.action) return Response.json({ error: "Choose an action" }, { status: 400 });
  const key = body.idempotencyKey || request.headers.get("idempotency-key") || "";
  const result = await withIdempotency<{ ok?: boolean; error?: string; id?: string; priceKes?: number; active?: boolean; results?: { channel: string; ok: boolean; detail: string }[] }>({
    key,
    storeId: access.store.id,
    userId: access.gate.staff.userId,
    operation: `product.${body.action}`,
    payload: body,
    run: async () => {
      try {
        if (body.action === "visibility" && body.id && typeof body.active === "boolean") {
          const saved = await setProductActive(access.store.id, body.id, body.active);
          if (!saved) return { status: 404, body: { error: "Product was not found" } };
          return { status: 200, body: { ok: true } };
        }
        if (body.action === "delete" && body.id) {
          await deleteProduct(access.store.id, body.id);
          return { status: 200, body: { ok: true } };
        }
        if (body.action === "stock" && body.id && typeof body.quantity === "number") {
          const saved = await setVariantQuantity(access.store.id, body.id, body.colorName ?? "", body.sizeLabel ?? "", body.quantity, body.expected);
          if (saved === "conflict") return { status: 409, body: { error: "Stock changed while you were editing. Load it again." } };
          if (!saved) return { status: 404, body: { error: "That variation was not found" } };
          return { status: 200, body: { ok: true } };
        }
        if ((body.action === "update" || body.action === "publish") && body.product && typeof body.product === "object") {
          const channel = body.channel;
          const publishChannel = channel === "website" || channel === "instagram" || channel === "facebook" || channel === "x" || channel === "all" ? channel : null;
          if (body.action === "publish" && !publishChannel) return { status: 400, body: { error: "Choose where to publish" } };
          const parsed = productInputSchema.safeParse({ ...(body.product as object), industry: access.store.industry });
          if (!parsed.success) return { status: 400, body: { error: parsed.error.issues[0]?.message ?? "Check the product" } };
          if (!parsed.data.id) return { status: 400, body: { error: "Product was not found" } };
          const website = publishChannel === "website" || publishChannel === "all";
          const departments: { department: string; category: string }[] = [];
          for (const entry of parsed.data.departments) {
            departments.push({ department: entry.department, category: await ensureCategory(access.store.id, entry.department, entry.category) });
          }
          const saved = { ...parsed.data, departments, active: website || parsed.data.active };
          await upsertProduct(access.store.id, saved);
          if (body.action === "publish" && publishChannel) {
            const published = await publishSavedProduct({
              storeId: access.store.id,
              slug,
              productId: parsed.data.id,
              name: saved.name,
              subtitle: saved.subtitle,
              description: saved.description,
              priceKes: saved.priceKes,
              marketing: saved.marketing ?? "",
              imageKeys: saved.images.map((image) => image.image),
              channel: publishChannel,
              operationKey: key,
            });
            return { status: 200, body: { ok: true, id: parsed.data.id, active: published.active, results: published.results } };
          }
          return { status: 200, body: { ok: true, id: parsed.data.id, priceKes: shillingsFromCents(Math.round(parsed.data.priceKes * 100)) } };
        }
        return { status: 400, body: { error: "Choose an action" } };
      } catch (error) {
        if (error instanceof StoreEditError) return { status: 400, body: { error: error.message } };
        throw error;
      }
    },
  });
  revalidateTag(`studio:${access.store.id}`, "max");
  revalidateTag(`storefront:${slug}`, "max");
  revalidateTag(`storefront:${CUSTOMS_SLUG}`, "max");
  revalidatePath(`/${slug}`);
  revalidatePath(`/${CUSTOMS_SLUG}`);
  return Response.json(result.body, { status: result.status });
}

function sniffImage(buffer: Buffer) {
  if (buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { type: "image/webp", ext: "webp" };
  }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { type: "image/jpeg", ext: "jpg" };
  }
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer.toString("ascii", 1, 4) === "PNG") {
    return { type: "image/png", ext: "png" };
  }
  return null;
}

async function storeProductPhoto(request: Request) {
  if (!storageConfigured()) return Response.json({ error: "Image storage is not configured" }, { status: 503 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "That photo did not arrive. Try a smaller JPEG." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 32) return Response.json({ error: "Choose an image" }, { status: 400 });
  if (file.size > 5_000_000) return Response.json({ error: "Image must be under 5 MB after compression" }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buffer);
  if (!kind) return Response.json({ error: "Use a JPEG, PNG, or WebP image" }, { status: 400 });
  const key = `uploads/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${kind.ext}`;
  if (!isSafeObjectKey(key)) return Response.json({ error: "Could not store that image" }, { status: 400 });
  try {
    await putObject(key, buffer, kind.type);
  } catch {
    return Response.json({ error: "Image storage failed. Try again." }, { status: 500 });
  }
  return Response.json({ key });
}
