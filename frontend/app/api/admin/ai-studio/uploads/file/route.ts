import { isPrivateStudioKey } from "@/lib/ai-studio/uploads";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import { requireStaff } from "@/lib/ai-studio/guard";
import { isSafeObjectKey } from "@/lib/images";
import { findSessionImageByKey, readUploadSession } from "@/lib/db/ai-uploads";
import { getObject } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!isSafeObjectKey(key) || !isPrivateStudioKey(key)) return new Response("Not found", { status: 404 });
  const image = await findSessionImageByKey(key);
  if (!image || (image.storageKey !== key && image.thumbKey !== key)) return new Response("Not found", { status: 404 });
  const session = await readUploadSession(image.sessionId);
  if (!session || !canReadSession(gate, session.storeId)) return new Response("Not found", { status: 404 });
  const object = await getObject(key);
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(object.bytes), {
    headers: {
      "Content-Type": object.contentType,
      "Cache-Control": key === image.thumbKey ? "private, max-age=300" : "private, no-store",
    },
  });
}
