import { requireCommerce } from "@/lib/commerce/access";
import { finishSignedPhoto, signStudioPhoto } from "@/lib/commerce/photos";
import { acceptUpload, canReadSession, uploadFailure, UploadActionError } from "@/lib/ai-studio/upload-actions";
import { ensureSessionColour, readUploadSession, removeUploadImage, setUploadBaseline } from "@/lib/db/ai-uploads";
import { MAX_PRODUCT_IMAGES } from "@/lib/stores";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      const sessionId = String(form.get("sessionId") ?? "");
      const colourName = String(form.get("colourName") ?? "Default");
      if (!(file instanceof File) || !sessionId) return Response.json({ error: "Choose a photograph" }, { status: 400 });
      const current = await readUploadSession(sessionId);
      const used = current?.images.filter((image) => image.colourName.toLowerCase() === colourName.trim().toLowerCase()).length ?? 0;
      if (used >= MAX_PRODUCT_IMAGES) return Response.json({ error: `A colour can have at most ${MAX_PRODUCT_IMAGES} photographs.` }, { status: 400 });
      if (current) await ensureSessionColour(sessionId, colourName);
      const session = await acceptUpload(access.gate, sessionId, colourName, file);
      return Response.json({ session });
    }
    const body = (await request.json().catch(() => null)) as { sessionId?: string; contentType?: string; key?: string; colourName?: string; imageId?: string; baseline?: boolean } | null;
    if (!body?.sessionId) return Response.json({ error: "Choose a product" }, { status: 400 });
    if (body.baseline && body.imageId) {
      const current = await readUploadSession(body.sessionId);
      if (!current || !canReadSession(access.gate, current.storeId)) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      const session = await setUploadBaseline(body.sessionId, body.imageId);
      if (!session) return Response.json({ error: "Photograph was not found" }, { status: 404 });
      return Response.json({ session });
    }
    if (body.key) {
      await ensureSessionColour(body.sessionId, body.colourName || "Default");
      const session = await finishSignedPhoto(access.gate, body.sessionId, body.key, body.colourName || "Default");
      return Response.json({ session });
    }
    const signed = await signStudioPhoto(access.gate, body.sessionId, body.contentType || "image/webp", body.colourName || "Default");
    return Response.json(signed);
  } catch (error) {
    if (error instanceof UploadActionError) return uploadFailure(error);
    console.error(error);
    return Response.json({ error: "The photograph could not be saved" }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const body = (await request.json().catch(() => null)) as { sessionId?: string; imageId?: string } | null;
  if (!body?.sessionId || !body.imageId) return Response.json({ error: "Choose a photograph" }, { status: 400 });
  const session = await readUploadSession(body.sessionId);
  if (!session || !canReadSession(access.gate, session.storeId)) return Response.json({ error: "Photograph was not found" }, { status: 404 });
  const updated = await removeUploadImage(body.sessionId, body.imageId);
  if (!updated) return Response.json({ error: "Photograph was not found" }, { status: 404 });
  return Response.json({ ok: true });
}
