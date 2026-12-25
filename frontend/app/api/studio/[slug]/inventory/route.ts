import { revalidateTag } from "next/cache";
import { requireCommerce } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { decideStock, inventorySnapshot, proposeStock } from "@/lib/commerce/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    const snapshot = await inventorySnapshot(access.store.id);
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const status = url.searchParams.get("status") ?? "all";
    const category = url.searchParams.get("category") ?? "all";
    const sort = url.searchParams.get("sort") ?? "name";
    const rawPage = Number(url.searchParams.get("page") || 1);
    const rawPageSize = Number(url.searchParams.get("pageSize") || 20);
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1;
    const pageSize = Number.isFinite(rawPageSize) ? Math.min(48, Math.max(1, Math.trunc(rawPageSize))) : 20;
    let rows = snapshot.rows.filter((row) => {
      if (q && !`${row.name} ${row.sku} ${row.barcode}`.toLowerCase().includes(q)) return false;
      if (category !== "all" && row.category !== category) return false;
      if (status === "low" && !row.low) return false;
      if (status === "out" && !row.out) return false;
      if (status === "in" && row.available <= 0) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      if (sort === "stock") return a.available - b.available;
      if (sort === "updated") return b.updatedAt.localeCompare(a.updatedAt);
      return a.name.localeCompare(b.name);
    });
    const start = (page - 1) * pageSize;
    const categories = [...new Set(snapshot.rows.map((row) => row.category).filter(Boolean))];
    return Response.json(
      {
        rows: rows.slice(start, start + pageSize),
        total: rows.length,
        page,
        pageSize,
        categories,
        proposals: snapshot.proposals,
        canDecide: access.gate.staff.role === "owner" || access.gate.staff.role === "administrator",
        low: snapshot.low,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.inventory.get", { slug });
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      proposalId?: string;
      productId?: string;
      colorName?: string;
      sizeLabel?: string;
      proposedQuantity?: number;
      reason?: string;
    } | null;
    if ((body?.action === "approve" || body?.action === "reject") && body.proposalId) {
      const result = await decideStock({ storeId: access.store.id, staff: access.gate.staff, proposalId: body.proposalId, approve: body.action === "approve" });
      if ("error" in result) return Response.json({ error: result.error }, { status: 400, headers: NO_STORE });
      revalidateTag(`studio:${access.store.id}`, "max");
      return Response.json({ ok: true, snapshot: await inventorySnapshot(access.store.id) }, { headers: NO_STORE });
    }
    if (!body?.productId || typeof body.proposedQuantity !== "number") {
      return Response.json({ error: "Enter the new quantity" }, { status: 400, headers: NO_STORE });
    }
    const result = await proposeStock({
      storeId: access.store.id,
      staff: access.gate.staff,
      productId: body.productId,
      colorName: body.colorName ?? "",
      sizeLabel: body.sizeLabel ?? "",
      proposedQuantity: body.proposedQuantity,
      reason: body.reason ?? "",
    });
    if ("error" in result) return Response.json({ error: result.error }, { status: 400, headers: NO_STORE });
    return Response.json({ ok: true, snapshot: await inventorySnapshot(access.store.id) }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.inventory.post", { slug });
  }
}
