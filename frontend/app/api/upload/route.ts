import { cookies } from "next/headers";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getStoreById } from "@/lib/db/queries";
import { aiStorageLedger } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";
import { putObject, storageConfigured } from "@/lib/storage";

export const runtime = "nodejs";

function sniff(buffer: Buffer) {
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

export async function POST(request: Request) {
  try {
    const jar = await cookies();
    const platform = await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value);
    const storeSession = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
    const store = storeSession ? await getStoreById(storeSession.storeId) : null;
    const staff = await readStaffContext("either");
    const storeAllowed = Boolean(storeSession && store?.adminAccessEnabled && store.slug === storeSession.slug);
    const staffAllowed = Boolean(staff?.storeId);
    if (!platform && !storeAllowed && !staffAllowed) {
      return Response.json({ error: "Sign in to upload images" }, { status: 401 });
    }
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
    const kind = sniff(buffer);
    if (!kind) return Response.json({ error: "Use a JPEG, PNG, or WebP image" }, { status: 400 });

    const key = `uploads/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${kind.ext}`;
    if (!isSafeObjectKey(key)) return Response.json({ error: "Could not store that image" }, { status: 400 });
    try {
      await putObject(key, buffer, kind.type);
    } catch (error) {
      const failure = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
      const code = failure.Code || failure.name || "";
      console.error("upload storage", failure.$metadata?.httpStatusCode || "", code);
      if (code === "SignatureDoesNotMatch") {
        return Response.json(
          { error: "Image storage rejected the signature. The storage secret on this server does not match Neon." },
          { status: 500 },
        );
      }
      return Response.json({ error: "Image storage failed. Try again." }, { status: 500 });
    }
    const ownerId = staff?.storeId || store?.id || null;
    if (ownerId) {
      await db.insert(aiStorageLedger).values({
        id: crypto.randomUUID(),
        storeId: ownerId,
        staffUserId: staff?.userId ?? null,
        storageKey: key,
        byteSize: buffer.length,
        kind: "upload",
      }).catch((error) => console.error("storage ledger", error));
    }
    return Response.json({ key });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Upload failed" }, { status: 500 });
  }
}
