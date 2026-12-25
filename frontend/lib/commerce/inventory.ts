import { unstable_cache } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import type { StaffContext } from "@/lib/ai-studio/guard";
import { toIsoTimestamp } from "@/lib/commerce/errors";
import { db } from "@/lib/db";
import { adminAuditLogs, aiStockProposals, orderItems, orders, productDepartments, productImages, productInventory, products } from "@/lib/db/schema";
import { setVariantQuantity } from "@/lib/db/mutations";

const OPEN = ["placed", "received", "paid", "packing", "ready", "out_for_delivery"];

export type InventoryProductSummary = {
  id: string;
  name: string;
  active: boolean;
  sku: string;
  barcode: string;
  updatedAt: Date;
};

export async function inventorySnapshot(storeId: string) {
  return unstable_cache(() => readInventory(storeId), ["inventory", storeId], { revalidate: 20, tags: [`studio:${storeId}`] })();
}

export async function readInventory(storeId: string, prefetchedProducts?: InventoryProductSummary[]) {
  const productRows = (
    prefetchedProducts ??
    (await db
      .select({ id: products.id, name: products.name, active: products.active, sku: products.sku, barcode: products.barcode, updatedAt: products.updatedAt })
      .from(products)
      .where(eq(products.storeId, storeId)))
  ).filter((product) => product.active);
  const ids = productRows.map((product) => product.id);
  const [stockRows, heldOrders, images, departments] = ids.length === 0
    ? [[], [], [], []] as const
    : await Promise.all([
        db.select().from(productInventory).where(inArray(productInventory.productId, ids)),
        db
          .select({
            productId: orderItems.productId,
            color: orderItems.color,
            size: orderItems.size,
            quantity: orderItems.quantity,
          })
          .from(orderItems)
          .innerJoin(orders, eq(orderItems.orderId, orders.id))
          .where(and(eq(orders.storeId, storeId), eq(orders.inventoryHeld, true), inArray(orders.status, OPEN))),
        db.select({ productId: productImages.productId, image: productImages.image, sort: productImages.sort }).from(productImages).where(inArray(productImages.productId, ids)).orderBy(productImages.sort),
        db.select({ productId: productDepartments.productId, category: productDepartments.category }).from(productDepartments).where(inArray(productDepartments.productId, ids)),
      ]);
  const names = new Map(productRows.map((product) => [product.id, product]));
  const thumbs = new Map<string, string>();
  for (const image of images) if (names.has(image.productId) && !thumbs.has(image.productId)) thumbs.set(image.productId, image.image);
  const categories = new Map<string, string>();
  for (const entry of departments) if (!categories.has(entry.productId)) categories.set(entry.productId, entry.category);
  const stock = stockRows.filter((row) => names.has(row.productId));
  const reservedFor = (productId: string, color: string, size: string) =>
    heldOrders
      .filter((item) => item.productId === productId && (item.color ?? "") === color && (item.size ?? "") === size)
      .reduce((sum, item) => sum + item.quantity, 0);
  const rows = stock.map((row) => {
    const reserved = reservedFor(row.productId, row.colorName, row.sizeLabel);
    const available = row.quantity;
    return {
      id: row.id,
      productId: row.productId,
      name: names.get(row.productId)?.name ?? "Product",
      sku: names.get(row.productId)?.sku ?? "",
      barcode: names.get(row.productId)?.barcode ?? "",
      category: categories.get(row.productId) ?? "",
      image: thumbs.get(row.productId) ?? "",
      updatedAt: toIsoTimestamp(row.updatedAt ?? names.get(row.productId)?.updatedAt),
      colorName: row.colorName,
      sizeLabel: row.sizeLabel,
      available,
      reserved,
      current: available + reserved,
      low: available <= 2,
      out: available <= 0,
    };
  });
  const proposals = await db
    .select()
    .from(aiStockProposals)
    .where(eq(aiStockProposals.storeId, storeId))
    .orderBy(desc(aiStockProposals.createdAt))
    .limit(40);
  const value = rows.reduce((sum, row) => sum + row.available, 0);
  return {
    rows,
    proposals: proposals.filter((proposal) => names.has(proposal.productId)).map((proposal) => ({
      id: proposal.id,
      productId: proposal.productId,
      name: names.get(proposal.productId)?.name ?? "Product",
      colorName: proposal.colorName,
      sizeLabel: proposal.sizeLabel,
      previousQuantity: proposal.previousQuantity,
      proposedQuantity: proposal.proposedQuantity,
      reason: proposal.reason,
      status: proposal.status,
      createdAt: toIsoTimestamp(proposal.createdAt),
    })),
    units: value,
    low: rows.filter((row) => row.low).length,
  };
}

export async function proposeStock(input: {
  storeId: string;
  staff: StaffContext;
  productId: string;
  colorName: string;
  sizeLabel: string;
  proposedQuantity: number;
  reason: string;
}) {
  const [row] = await db
    .select()
    .from(productInventory)
    .where(
      and(
        eq(productInventory.productId, input.productId),
        eq(productInventory.colorName, input.colorName),
        eq(productInventory.sizeLabel, input.sizeLabel),
      ),
    )
    .limit(1);
  if (!row) return { error: "That variant was not found" as const };
  const id = crypto.randomUUID();
  await db.insert(aiStockProposals).values({
    id,
    storeId: input.storeId,
    productId: input.productId,
    colorName: input.colorName,
    sizeLabel: input.sizeLabel,
    previousQuantity: row.quantity,
    proposedQuantity: input.proposedQuantity,
    reason: input.reason.trim() || "Suggested stock adjustment. This change is pending until someone with permission approves it.",
    requestedBy: input.staff.userId,
  });
  await db.insert(adminAuditLogs).values({
    id: crypto.randomUUID(),
    actorId: input.staff.userId,
    storeId: input.storeId,
    action: "stock.propose",
    entityType: "ai_stock_proposal",
    entityId: id,
    metadata: { previous: row.quantity, proposed: input.proposedQuantity },
  });
  return { id };
}

export async function decideStock(input: { storeId: string; staff: StaffContext; proposalId: string; approve: boolean }) {
  if (!canSaveGeneratedProduct(input.staff.role)) return { error: "An owner or administrator has to approve stock changes" as const };
  const [proposal] = await db.select().from(aiStockProposals).where(eq(aiStockProposals.id, input.proposalId)).limit(1);
  if (!proposal || proposal.storeId !== input.storeId) return { error: "Suggestion was not found" as const };
  if (proposal.status !== "pending") return { error: "This suggestion was already decided" as const };
  const claimed = await db
    .update(aiStockProposals)
    .set({ status: input.approve ? "approved" : "rejected", decidedBy: input.staff.userId, decidedAt: new Date() })
    .where(and(eq(aiStockProposals.id, proposal.id), eq(aiStockProposals.status, "pending")))
    .returning({ id: aiStockProposals.id });
  if (claimed.length === 0) return { error: "This suggestion was already decided" as const };
  if (input.approve) {
    const saved = await setVariantQuantity(input.storeId, proposal.productId, proposal.colorName, proposal.sizeLabel, proposal.proposedQuantity, proposal.previousQuantity);
    if (saved === "conflict") {
      await db.update(aiStockProposals).set({ status: "pending", decidedBy: null, decidedAt: null }).where(eq(aiStockProposals.id, proposal.id));
      return { error: "Stock changed since this suggestion was made. Review it again." as const };
    }
    if (!saved) {
      await db.update(aiStockProposals).set({ status: "pending", decidedBy: null, decidedAt: null }).where(eq(aiStockProposals.id, proposal.id));
      return { error: "The quantity could not be updated" as const };
    }
  }
  await db
    .update(aiStockProposals)
    .set({ status: input.approve ? "approved" : "rejected", decidedBy: input.staff.userId, decidedAt: new Date() })
    .where(eq(aiStockProposals.id, proposal.id));
  await db.insert(adminAuditLogs).values({
    id: crypto.randomUUID(),
    actorId: input.staff.userId,
    storeId: input.storeId,
    action: input.approve ? "stock.approve" : "stock.reject",
    entityType: "ai_stock_proposal",
    entityId: proposal.id,
    metadata: { previous: proposal.previousQuantity, next: proposal.proposedQuantity, reason: proposal.reason },
  });
  return { ok: true as const };
}
