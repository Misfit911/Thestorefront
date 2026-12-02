import { after } from "next/server";
import { requireStaff } from "@/lib/ai-studio/guard";
import { generationFailure, processGeneration, startGeneration } from "@/lib/ai-studio/run-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import { listGenerations } from "@/lib/db/ai-studio";
import { readUploadSession } from "@/lib/db/ai-uploads";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId");
  if (sessionId) {
    const session = await readUploadSession(sessionId);
    if (!session || !canReadSession(gate, session.storeId)) return Response.json({ error: "Draft was not found" }, { status: 404 });
    const generations = await listGenerations(session.storeId, session.id);
    return Response.json({
      generations: generations.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    });
  }
  let storeId: string | null = null;
  if (gate.studio.kind === "store") storeId = gate.studio.storeId;
  else if (gate.staff.role !== "owner") storeId = gate.staff.storeId;
  else storeId = url.searchParams.get("storeId");
  const generations = await listGenerations(storeId);
  return Response.json({
    generations: generations.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { sessionId?: string; idempotencyKey?: string } | null;
  if (!body?.sessionId) return Response.json({ error: "Choose a draft" }, { status: 400 });
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey.length >= 8 && body.idempotencyKey.length <= 80
      ? body.idempotencyKey
      : crypto.randomUUID();
  try {
    const started = await startGeneration(gate, body.sessionId, idempotencyKey);
    if (started.run) after(() => processGeneration(started.job.id));
    return Response.json(started);
  } catch (error) {
    return generationFailure(error);
  }
}
