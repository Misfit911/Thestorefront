import sharp from "sharp";
import { isPrivateStudioKey } from "@/lib/ai-studio/uploads";
import { isSafeObjectKey } from "@/lib/images";
import { catalogueThumbKey, getObject, putObject } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ key: string[] }> }) {
  const { key } = await context.params;
  const objectKey = key.map((part) => decodeURIComponent(part)).join("/");
  if (!isSafeObjectKey(objectKey) || isPrivateStudioKey(objectKey)) return new Response("Not found", { status: 404 });
  try {
    const thumb = new URL(request.url).searchParams.get("w") === "400";
    const storedKey = thumb ? catalogueThumbKey(objectKey) : objectKey;
    let object = thumb ? await getObject(storedKey).catch(() => null) : null;
    if (!object) {
      object = await getObject(objectKey);
      if (!object) return new Response("Not found", { status: 404 });
      if (thumb) {
        const bytes = await sharp(Buffer.from(object.bytes)).rotate().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
        await putObject(storedKey, bytes, "image/webp").catch(() => undefined);
        object = { bytes, contentType: "image/webp" };
      }
    }
    return new Response(Buffer.from(object.bytes), {
      headers: {
        "Content-Type": object.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error(error);
    return new Response("Not found", { status: 404 });
  }
}
