import { eq } from "drizzle-orm";
import { catalogueProductInput, checkedDepartments } from "@/lib/ai-studio/catalogue-product";
import { generationSchema, keepKnownDepartments, nameWithoutColour, type GeneratedProductCopy } from "@/lib/ai-studio/generation";
import { canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { db } from "@/lib/db";
import {
  linkGenerationProduct,
  markSessionSaved,
  productForGeneration,
  readGeneration,
  saveGenerationEdits,
  storeCatalogue,
  storeDepartmentNames,
} from "@/lib/db/ai-generations";
import { readUploadSession } from "@/lib/db/ai-uploads";
import { addDepartment, deleteProduct, ensureCategory, StoreEditError, upsertProduct } from "@/lib/db/mutations";
import { getStoreById } from "@/lib/db/queries";
import { aiStorageLedger } from "@/lib/db/schema";
import sharp from "sharp";
import { catalogueThumbKey, deleteObject, getObject, putObject, storageConfigured } from "@/lib/storage";
import { CUSTOMS_SLUG, hasDepartmentRoom } from "@/lib/stores";
import { productInputSchema } from "@/lib/validators";

type Gate = { studio: StudioContext; staff: StaffContext };

async function resolveCatalogue(storeId: string, chosen: { department: string; category: string }[]) {
  let catalogue = await storeCatalogue(storeId);
  for (const entry of chosen) {
    const known = catalogue.find((item) => item.slug === entry.department || item.name.toLowerCase() === entry.department.toLowerCase());
    if (known) continue;
    if (!hasDepartmentRoom(catalogue.length)) {
      throw new GenerationActionError("This shop already has 10 main categories. Choose an existing one.", 400);
    }
    try {
      await addDepartment(storeId, entry.department);
    } catch (error) {
      if (error instanceof StoreEditError) throw new GenerationActionError(error.message, 400);
      throw error;
    }
    catalogue = await storeCatalogue(storeId);
  }
  return catalogue;
}

export async function saveGeneratedCatalogue(
  gate: Gate,
  jobId: string,
  body: {
    copy: GeneratedProductCopy;
    departments: { department: string; category: string }[];
    publish?: boolean;
    deliveryReturns?: string;
    compareAtKes?: number | null;
    membersOnly?: boolean;
    badge?: string | null;
    sku?: string;
    barcode?: string;
    weight?: string;
    seoTitle?: string;
    seoDescription?: string;
    marketing?: string;
    imageLinks?: { colorName: string; links: string[] }[];
  },
) {
  if (!canSaveGeneratedProduct(gate.staff.role)) {
    throw new GenerationActionError("Only an owner or administrator can add this product to the catalogue.", 403);
  }
  const job = await readGeneration(jobId);
  if (!job || !canReadSession(gate, job.storeId)) throw new GenerationActionError("Generation was not found", 404);
  if (job.status !== "completed") throw new GenerationActionError("Generate the product copy before saving.", 409);
  const existing = await productForGeneration(job.id);
  if (existing) return { productId: existing.productId, alreadySaved: true };

  const session = await readUploadSession(job.sessionId);
  if (!session || session.storeId !== job.storeId) throw new GenerationActionError("Draft was not found", 404);
  if (session.status === "saved") throw new GenerationActionError("This draft is already in the catalogue.", 409);
  const store = await getStoreById(session.storeId);
  if (!store || store.slug === CUSTOMS_SLUG) throw new GenerationActionError("Add this product from the shop that sells it.", 400);
  if (!storageConfigured()) throw new GenerationActionError("Image storage is not configured", 503);

  const catalogue = await resolveCatalogue(session.storeId, body.departments);
  let departments: { department: string; category: string }[];
  try {
    departments = checkedDepartments(body.departments.map((entry) => ({
      department: catalogue.find((item) => item.slug === entry.department || item.name.toLowerCase() === entry.department.toLowerCase())?.slug ?? entry.department,
      category: entry.category,
    })), catalogue);
  } catch (error) {
    throw new GenerationActionError(error instanceof Error ? error.message : "Choose a department", 400);
  }
  const known = await storeDepartmentNames(session.storeId);
  const colourNames = session.colours.map((colour) => colour.name);
  const parsedCopy = generationSchema.safeParse(keepKnownDepartments({
    ...body.copy,
    name: nameWithoutColour(body.copy.name, colourNames),
  }, known));
  if (!parsedCopy.success) throw new GenerationActionError(parsedCopy.error.issues[0]?.message ?? "Check the generated copy", 400);
  const previous = job.output && typeof job.output === "object" ? (job.output as Record<string, unknown>) : null;
  await saveGenerationEdits(job.id, previous && "commerce" in previous ? { ...parsedCopy.data, commerce: previous.commerce } : parsedCopy.data);

  const copied: string[] = [];
  const productId = crypto.randomUUID();
  let stored = false;
  try {
    const assigned = [];
    for (const entry of departments) {
      assigned.push({ department: entry.department, category: await ensureCategory(session.storeId, entry.department, entry.category) });
    }
    const images = await copyCatalogueImages(session, copied, body.imageLinks ?? []);
    const input = catalogueProductInput({
      id: productId,
      copy: parsedCopy.data,
      sellingPriceCents: session.sellingPriceCents,
      colours: session.colours,
      sizes: session.sizes,
      stock: session.stock,
      images,
      departments: assigned,
      active: body.publish === true,
      deliveryReturns: body.deliveryReturns,
      compareAtKes: body.compareAtKes,
      membersOnly: body.membersOnly,
      badge: body.badge,
      sku: body.sku,
      barcode: body.barcode,
      weight: body.weight,
      seoTitle: body.seoTitle,
      seoDescription: body.seoDescription,
      marketing: body.marketing,
    });
    const product = productInputSchema.safeParse(input);
    if (!product.success) throw new GenerationActionError(product.error.issues[0]?.message ?? "Check the product details", 400);
    try {
      await upsertProduct(session.storeId, product.data);
    } catch (error) {
      if (error instanceof StoreEditError) throw new GenerationActionError(error.message, 400);
      throw error;
    }
    stored = true;
    const linked = await linkGenerationProduct(job.id, productId, gate.staff.userId);
    if (!linked) {
      await deleteProduct(session.storeId, productId);
      await Promise.all(copied.map((key) => deleteObject(key).catch(() => undefined)));
      const winner = await productForGeneration(job.id);
      if (!winner) throw new GenerationActionError("The product could not be saved", 409);
      return { productId: winner.productId, alreadySaved: true };
    }
  } catch (error) {
    if (!stored) await Promise.all(copied.map((key) => deleteObject(key).catch(() => undefined)));
    throw error;
  }
  await markSessionSaved(session.id);
  await releasePrivateImages(session.images);
  return { productId, alreadySaved: false };
}

async function writeThumb(key: string, bytes: Buffer) {
  const thumb = await sharp(bytes).rotate().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
  await putObject(catalogueThumbKey(key), thumb, "image/webp");
}

async function copyCatalogueImages(
  session: NonNullable<Awaited<ReturnType<typeof readUploadSession>>>,
  copied: string[],
  imageLinks: { colorName: string; links: string[] }[],
) {
  const images: { key: string; colourName: string }[] = [];
  const year = new Date().getUTCFullYear();
  for (const colour of session.colours) {
    const group = session.images.filter((image) => image.colourName === colour.name).sort((a, b) => a.sort - b.sort);
    for (const image of group) {
      const object = await getObject(image.storageKey).catch(() => null);
      if (!object) throw new GenerationActionError("A photograph could not be copied.", 400);
      const key = `uploads/${year}/${crypto.randomUUID()}.webp`;
      await putObject(key, Buffer.from(object.bytes), "image/webp");
      await writeThumb(key, Buffer.from(object.bytes));
      copied.push(key);
      images.push({ key, colourName: colour.name });
    }
  }
  for (const group of imageLinks) {
    const colourName = group.colorName.trim();
    if (!colourName) continue;
    for (const link of group.links) {
      const key = link.trim();
      if (!key) continue;
      if (key.startsWith("ai-studio/")) {
        const object = await getObject(key).catch(() => null);
        if (!object) throw new GenerationActionError("A photograph could not be copied.", 400);
        const stored = `uploads/${year}/${crypto.randomUUID()}.webp`;
        await putObject(stored, Buffer.from(object.bytes), object.contentType || "image/webp");
        await writeThumb(stored, Buffer.from(object.bytes));
        copied.push(stored);
        images.push({ key: stored, colourName });
      } else {
        images.push({ key, colourName });
      }
    }
  }
  if (images.length === 0) throw new GenerationActionError("Add a photograph before saving.", 400);
  return images;
}

async function releasePrivateImages(images: { storageKey: string; thumbKey: string; modelKey: string | null }[]) {
  for (const image of images) {
    try {
      await deleteObject(image.storageKey);
      await deleteObject(image.thumbKey);
      if (image.modelKey) await deleteObject(image.modelKey);
      const releasedAt = new Date();
      await db.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.storageKey));
      await db.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.thumbKey));
      if (image.modelKey) await db.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.modelKey));
    } catch (error) {
      console.error("release studio image", error instanceof Error ? error.name : "error");
    }
  }
}
