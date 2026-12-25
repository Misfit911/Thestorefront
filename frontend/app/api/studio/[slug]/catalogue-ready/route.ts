import { revalidatePath, revalidateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { requireCommerce, canPublish } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { chooseCatalogueEntry, StoreEditError } from "@/lib/db/mutations";
import { db } from "@/lib/db";
import { stores } from "@/lib/db/schema";
import { departmentCatalogue } from "@/lib/industries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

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
    if (!canPublish(access.gate.staff.role)) {
      return Response.json({ error: "Only an owner or administrator can choose departments." }, { status: 403, headers: NO_STORE });
    }
    const body = (await request.json().catch(() => null)) as { departmentIds?: string[] } | null;
    const ids = [...new Set((body?.departmentIds ?? []).filter((id) => typeof id === "string" && id.length > 0))];
    if (ids.length === 0) return Response.json({ error: "Choose at least one department" }, { status: 400, headers: NO_STORE });
    const allowed = new Set(departmentCatalogue(access.store.industry).map((entry) => entry.id));
    if (ids.some((id) => !allowed.has(id))) {
      return Response.json({ error: "Choose a department for this industry" }, { status: 400, headers: NO_STORE });
    }
    try {
      for (const departmentId of ids) {
        await chooseCatalogueEntry(access.store.id, { departmentId, selected: true });
      }
      await db.update(stores).set({ catalogueReady: true }).where(eq(stores.id, access.store.id));
    } catch (error) {
      if (error instanceof StoreEditError) return Response.json({ error: error.message }, { status: 400, headers: NO_STORE });
      throw error;
    }
    revalidateTag(`studio:${access.store.id}`, "max");
    revalidateTag(`storefront:${slug}`, "max");
    revalidatePath(`/${slug}/studio`);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.catalogueReady.post", { slug });
  }
}
