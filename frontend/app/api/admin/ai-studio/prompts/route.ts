import { DEFAULT_SYSTEM_PROMPT } from "@/lib/ai-studio/generation";
import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { promptInputSchema } from "@/lib/ai-studio/validators";
import { activePrompt, savePrompt } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const storeId = new URL(request.url).searchParams.get("storeId");
  const prompt = await activePrompt(storeId);
  return Response.json({ prompt, suggested: DEFAULT_SYSTEM_PROMPT });
}

export async function PUT(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const parsed = promptInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Write the store prompt", 400);
  const id = await savePrompt(gate.staff.userId, parsed.data.body, parsed.data.storeId || null);
  return Response.json({ ok: true, id });
}
