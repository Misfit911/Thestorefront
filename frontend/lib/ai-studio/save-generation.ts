import { eq } from "drizzle-orm";
import { catalogueProductInput, checkedDepartments } from "@/lib/ai-studio/catalogue-product";
import { generationSchema, keepKnownDepartments, nameWithoutColour, type GeneratedProductCopy } from "@/lib/ai-studio/generation";
import { canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import { effectiveAttributes, readSellerInput, sanitizeDetailsForIndustry } from "@/lib/commerce/draft";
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
import { variantRules, type VariantSelection } from "@/lib/industries";
import { catalogueThumbKey, deleteObject, getObject, putObject, storageConfigured } from "@/lib/storage";
import { CUSTOMS_SLUG, hasDepartmentRoom } from "@/lib/stores";
import { productInputSchema } from "@/lib/validators";
import type { SocialCaptions } from "@/lib/social-captions";

type Gate = { studio: StudioContext; staff: StaffContext };

async function resolveCatalogue(storeId: string, chosen: { department: string; category: string }[]) {
  let catalogue = await storeCatalogue(storeId);
  for (const entry of chosen) {
    const known = catalogue.find((item) => item.slug === entry.department || item.name.toLowerCase() === entry.department.toLowerCase());
    if (known) continue;
    const shop = await getStoreById(storeId);
    if (!hasDepartmentRoom(catalogue.length, shop?.plan)) {
      throw new GenerationActionError("This shop is at its department limit. Choose an existing department.", 400);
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
    weightKg?: number | null;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
    shippingCategory?: string | null;
    seoTitle?: string;
    seoDescription?: string;
    marketing?: string;
    socialCaptions?: SocialCaptions;
    details?: Record<string, string>;
    imageLinks?: { colorName: string; links: string[] }[];
    variants?: {
      colours: { name: string; hex: string }[];
      sizes: { label: string }[];
      stock: { colourName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
    };
    variantAttributes?: VariantSelection;
    priceCents?: number;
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

  let chosenDepartments = body.departments;
  if (chosenDepartments.length === 0 && body.publish !== true) {
    const existing = await storeCatalogue(session.storeId);
    const first = existing[0];
    if (!first) throw new GenerationActionError("Add a department before saving this draft.", 400);
    chosenDepartments = [{ department: first.slug, category: first.categories[0] || "General" }];
  }
  const catalogue = await resolveCatalogue(session.storeId, chosenDepartments);
  let departments: { department: string; category: string }[];
  try {
    departments = checkedDepartments(chosenDepartments.map((entry) => ({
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
    const images = await copyCatalogueImages(session, copied, body.imageLinks ?? [], Boolean(body.variants && body.variants.colours.length === 0));
    const input = catalogueProductInput({
      id: productId,
      copy: parsedCopy.data,
      sellingPriceCents: body.priceCents && body.priceCents > 0 ? body.priceCents : session.sellingPriceCents,
      colours: body.variants ? body.variants.colours : session.colours,
      sizes: body.variants ? body.variants.sizes : session.sizes,
      stock: body.variants ? body.variants.stock : session.stock,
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
      weightKg: body.weightKg !== undefined ? body.weightKg : (parsedCopy.data.weightKg ?? null),
      lengthCm: body.lengthCm ?? null,
      widthCm: body.widthCm ?? null,
      heightCm: body.heightCm ?? null,
      shippingCategory: body.shippingCategory !== undefined ? body.shippingCategory : (parsedCopy.data.shippingCategory ?? null),
      seoTitle: body.seoTitle,
      seoDescription: body.seoDescription,
      marketing: body.marketing,
      ...(body.socialCaptions !== undefined ? { socialCaptions: body.socialCaptions } : {}),
      ...(body.details !== undefined ? { details: sanitizeDetailsForIndustry(body.details, store.industry) } : {}),
      variantAttributes: body.variantAttributes,
    });
    const product = productInputSchema.safeParse({ ...input, industry: store.industry });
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
  detachColours = false,
) {
  const images: { key: string; colourName: string }[] = [];
  const year = new Date().getUTCFullYear();
  const groups = detachColours
    ? [{ name: "", images: [...session.images].sort((a, b) => a.sort - b.sort) }]
    : session.colours.map((colour) => ({
        name: colour.name,
        images: session.images.filter((image) => image.colourName === colour.name || image.colourName === colour.id).sort((a, b) => a.sort - b.sort),
      }));
  if (!detachColours && groups.every((group) => group.images.length === 0) && session.images.length > 0) {
    groups.push({ name: "", images: [...session.images].sort((a, b) => a.sort - b.sort) });
  }
  for (const colour of groups) {
    const group = colour.images;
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

export async function saveUnfinishedSession(gate: Gate, sessionId: string) {
  if (!canSaveGeneratedProduct(gate.staff.role)) {
    throw new GenerationActionError("Only an owner or administrator can save this product.", 403);
  }
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  if (session.status === "saved") return { productId: "", alreadySaved: true as const };
  const store = await getStoreById(session.storeId);
  if (!store || store.slug === CUSTOMS_SLUG) throw new GenerationActionError("Add this product from the shop that sells it.", 400);
  if (!storageConfigured()) throw new GenerationActionError("Image storage is not configured", 503);
  const sellerInput = readSellerInput(session.sellerInput);
  const attributes = effectiveAttributes(sellerInput, store.industry);
  const rules = variantRules(store.industry, attributes);
  const sellerDetails = sanitizeDetailsForIndustry(sellerInput.details, store.industry);
  const seller = session.sellerInput && typeof session.sellerInput === "object" ? (session.sellerInput as { notes?: string; priceKes?: number | null }) : {};
  const notes = (seller.notes || session.additionalPrompt || "").trim();
  const catalogue = await storeCatalogue(session.storeId);
  const first = catalogue[0];
  if (!first) throw new GenerationActionError("Add a department before saving this draft.", 400);
  const colours = rules.colour ? (session.colours.length > 0 ? session.colours : [{ name: "Default", hex: "#111111" }]) : [];
  const sizes = rules.size ? (session.sizes.length > 0 ? session.sizes : [{ label: "One size" }]) : [];
  const colourKeys = colours.length > 0 ? colours.map((colour) => colour.name) : [""];
  const sizeKeys = sizes.length > 0 ? sizes.map((size) => size.label) : [""];
  const stock = colourKeys.flatMap((colourName) =>
    sizeKeys.map((sizeLabel) => {
      const row = session.stock.find((item) => item.colourName.toLowerCase() === colourName.toLowerCase() && item.sizeLabel.toLowerCase() === sizeLabel.toLowerCase());
      return { colourName, sizeLabel, quantity: row && row.quantity > 0 ? row.quantity : 1, hidden: false };
    }),
  );
  const price = seller.priceKes && seller.priceKes > 0 ? seller.priceKes : session.sellingPriceCents > 0 ? session.sellingPriceCents / 100 : 1;
  const copied: string[] = [];
  const productId = crypto.randomUUID();
  try {
    const category = await ensureCategory(session.storeId, first.slug, first.categories[0] || "General");
    const images = await copyCatalogueImages(session, copied, [], colours.length === 0);
    const input = catalogueProductInput({
      id: productId,
      copy: {
        name: (notes.split(/[,\n]/)[0] || "Untitled draft").trim().slice(0, 80) || "Untitled draft",
        subtitle: "Draft",
        description: notes.slice(0, 4000) || "Saved from Product Studio.",
        category,
        gender: "unisex",
        kids: false,
        departments: [first.name],
        tags: ["draft"],
      },
      sellingPriceCents: Math.round(price * 100),
      colours,
      sizes,
      stock,
      images,
      departments: [{ department: first.slug, category }],
      active: false,
      ...(Object.keys(sellerDetails).length > 0 ? { details: sellerDetails } : {}),
      variantAttributes: attributes,
    });
    const product = productInputSchema.safeParse({ ...input, industry: store.industry });
    if (!product.success) throw new GenerationActionError(product.error.issues[0]?.message ?? "Check the product details", 400);
    await upsertProduct(session.storeId, product.data);
    await markSessionSaved(session.id);
    await releasePrivateImages(session.images);
    return { productId, alreadySaved: false as const };
  } catch (error) {
    await Promise.all(copied.map((key) => deleteObject(key).catch(() => undefined)));
    if (error instanceof GenerationActionError) throw error;
    if (error instanceof StoreEditError) throw new GenerationActionError(error.message, 400);
    throw error;
  }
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
