import { requireCommerce } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { finishSignedPhoto, signStudioPhoto } from "@/lib/commerce/photos";
import { merchantGroups } from "@/lib/commerce/colour-groups";
import { acceptUpload, canReadSession, uploadFailure, UploadActionError } from "@/lib/ai-studio/upload-actions";
import { studioLimits } from "@/lib/db/ai-studio";
import { assignUploadImage, createColourGroup, deleteColourGroup, ensureSessionColour, readUploadSession, removeUploadImage, setUploadBaseline } from "@/lib/db/ai-uploads";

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
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      const sessionId = String(form.get("sessionId") ?? "");
      const colourName = String(form.get("colourName") ?? "").trim();
      if (!(file instanceof File) || !sessionId) return Response.json({ error: "Choose a photograph" }, { status: 400 });
      const current = await readUploadSession(sessionId);
      if (current && !canReadSession(access.gate, current.storeId)) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      const limits = await studioLimits(access.gate.studio.storeId);
      const maxPerProduct = limits?.maxPhotosPerProduct ?? 35;
      const maxPerColour = limits?.maxPhotosPerColour ?? 7;
      if ((current?.images.length ?? 0) >= maxPerProduct) return Response.json({ error: `A product can have at most ${maxPerProduct} photographs.` }, { status: 400 });
      if (colourName) {
        const used = current?.images.filter((image) => image.colourName.toLowerCase() === colourName.toLowerCase()).length ?? 0;
        if (used >= maxPerColour) return Response.json({ error: `A colour can have at most ${maxPerColour} photographs.` }, { status: 400 });
        if (current) await ensureSessionColour(sessionId, colourName);
      }
      const session = await acceptUpload(access.gate, sessionId, colourName, file, colourName ? undefined : { baseline: false });
      return Response.json({ session });
    }
    const body = (await request.json().catch(() => null)) as { sessionId?: string; contentType?: string; key?: string; colourName?: string; imageId?: string; colourId?: string; baseline?: boolean; action?: string } | null;
    if (!body?.sessionId) return Response.json({ error: "Choose a product" }, { status: 400 });
    if (body.action === "colour" || body.action === "assign" || body.action === "remove-colour") {
      const current = await readUploadSession(body.sessionId);
      if (!current || !canReadSession(access.gate, current.storeId)) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      const limits = await studioLimits(current.storeId);
      if (body.action === "colour") {
        const groups = merchantGroups(current.colours);
        const maxColours = limits?.maxColours ?? 5;
        if (groups.length >= maxColours) return Response.json({ error: `A product can have at most ${maxColours} colours.` }, { status: 400 });
        const created = await createColourGroup(body.sessionId);
        return Response.json(created);
      }
      if (body.action === "remove-colour") {
        if (!body.colourId) return Response.json({ error: "Choose a colour" }, { status: 400 });
        const session = await deleteColourGroup(body.sessionId, body.colourId);
        if (!session) return Response.json({ error: "Colour was not found" }, { status: 404 });
        return Response.json({ session });
      }
      if (!body.imageId) return Response.json({ error: "Choose a photograph" }, { status: 400 });
      const colourId = body.colourId?.trim() ?? "";
      if (colourId) {
        const colour = current.colours.find((item) => item.id === colourId);
        if (!colour) return Response.json({ error: "Choose a colour" }, { status: 400 });
        const maxPerColour = limits?.maxPhotosPerColour ?? 7;
        const used = current.images.filter((image) => image.id !== body.imageId && (image.colourName === colour.id || image.colourName.toLowerCase() === colour.name.toLowerCase())).length;
        if (used >= maxPerColour) return Response.json({ error: `A colour can have at most ${maxPerColour} photographs.` }, { status: 400 });
      }
      const session = await assignUploadImage(body.sessionId, body.imageId, colourId);
      if (!session) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      return Response.json({ session });
    }
    if (body.baseline && body.imageId) {
      const current = await readUploadSession(body.sessionId);
      if (!current || !canReadSession(access.gate, current.storeId)) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      const session = await setUploadBaseline(body.sessionId, body.imageId);
      if (!session) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      return Response.json({ session });
    }
    if (body.key) {
      const colourName = body.colourName?.trim() ?? "";
      if (colourName) await ensureSessionColour(body.sessionId, colourName);
      const session = await finishSignedPhoto(access.gate, body.sessionId, body.key, colourName);
      return Response.json({ session });
    }
    const signed = await signStudioPhoto(access.gate, body.sessionId, body.contentType || "image/webp", body.colourName?.trim() ?? "");
    return Response.json(signed);
  } catch (error) {
    if (error instanceof UploadActionError) return uploadFailure(error);
    return safeStudioErrorResponse(error, "studio.photos.post", { slug });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ slug: string }> }) {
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
    const body = (await request.json().catch(() => null)) as { sessionId?: string; imageId?: string } | null;
    if (!body?.sessionId || !body.imageId) return Response.json({ error: "Choose a photograph" }, { status: 400, headers: NO_STORE });
    const session = await readUploadSession(body.sessionId);
    if (!session || !canReadSession(access.gate, session.storeId)) {
      return Response.json({ error: "Photograph was not found" }, { status: 404, headers: NO_STORE });
    }
    const updated = await removeUploadImage(body.sessionId, body.imageId, { promoteBaseline: false });
    if (!updated) return Response.json({ error: "Photograph was not found" }, { status: 404, headers: NO_STORE });
    return Response.json({ ok: true, session: updated }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.photos.delete", { slug });
  }
}
