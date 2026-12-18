import { and, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/lib/db";
import { aiStorageLedger, aiUploadImages, aiUploadSessions } from "@/lib/db/schema";
import { deleteObject, getObject, putObject } from "@/lib/storage";

const DRY_RUN = process.argv.includes("--dry-run");

function modelKeyFor(storageKey: string) {
  // Same convention as acceptUpload: <imageId>.webp -> <imageId>-model.webp
  return storageKey.replace(/\.webp$/, "-model.webp");
}

async function main() {
  const rows = await db
    .select({
      id: aiUploadImages.id,
      storageKey: aiUploadImages.storageKey,
      sessionId: aiUploadImages.sessionId,
      storeId: aiUploadSessions.storeId,
      staffUserId: aiUploadSessions.staffUserId,
    })
    .from(aiUploadImages)
    .innerJoin(aiUploadSessions, eq(aiUploadSessions.id, aiUploadImages.sessionId))
    .where(isNull(aiUploadImages.modelKey));

  console.info(`backfill: ${rows.length} images without a model key${DRY_RUN ? " (dry run)" : ""}`);
  let done = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    let written: string | null = null;
    try {
      if (!row.storageKey.endsWith(".webp")) {
        console.warn("backfill: unexpected storage key, skipped", row.id);
        skipped += 1;
        continue;
      }
      const source = await getObject(row.storageKey).catch(() => null);
      if (!source) {
        console.warn("backfill: source object missing, skipped", row.id);
        skipped += 1;
        continue;
      }
      if (DRY_RUN) continue;
      const bytes = await sharp(Buffer.from(source.bytes))
        .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 76 })
        .toBuffer();
      const modelKey = modelKeyFor(row.storageKey);
      await putObject(modelKey, bytes, "image/webp");
      written = modelKey;

      await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(aiUploadImages)
          .set({ modelKey })
          .where(and(eq(aiUploadImages.id, row.id), isNull(aiUploadImages.modelKey)))
          .returning({ id: aiUploadImages.id });
        if (!updated) return; // another run got there first; same derived key, so no orphan
        await tx.insert(aiStorageLedger).values({
          id: crypto.randomUUID(),
          storeId: row.storeId,
          staffUserId: row.staffUserId,
          storageKey: modelKey,
          byteSize: bytes.length,
          kind: "model",
          sessionId: row.sessionId,
        });
      });
      written = null;
      done += 1;
    } catch (error) {
      failed += 1;
      console.error("backfill: failed", row.id, error instanceof Error ? error.message : error);
      if (written) await deleteObject(written).catch(() => undefined);
    }
  }

  console.info(`backfill: updated ${done}, skipped ${skipped}, failed ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().then(() => process.exit(process.exitCode ?? 0));