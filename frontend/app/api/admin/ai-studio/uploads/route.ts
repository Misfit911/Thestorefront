import { requireStaff } from "@/lib/ai-studio/guard";
import { storeForUpload } from "@/lib/ai-studio/upload-actions";
import { listUploadSessions, sweepExpiredUploads } from "@/lib/db/ai-uploads";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  await sweepExpiredUploads().catch((error) => console.error("upload sweep", error));
  const storeId = await storeForUpload(gate, new URL(request.url).searchParams.get("storeId"));
  if (!storeId) return Response.json({ error: "Choose a store" }, { status: 400 });
  return Response.json({ sessions: await listUploadSessions(storeId) });
}
