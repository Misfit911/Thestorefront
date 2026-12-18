import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { providerPatchSchema } from "@/lib/ai-studio/validators";
import { removeProvider, saveProvider } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

function uniqueConflict(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /23505|unique/i.test(message);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  const parsed = providerPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the provider details", 400);
  if (parsed.data.isDefault && parsed.data.isFallback) return denied("Choose a default or a fallback, not both on one provider", 400);
  const apiKey = parsed.data.apiKey?.trim() ? parsed.data.apiKey : undefined;
  try {
    await saveProvider({
      actorId: gate.staff.userId,
      id,
      kind: parsed.data.kind,
      label: parsed.data.label,
      endpoint: parsed.data.endpoint,
      model: parsed.data.model,
      enabled: parsed.data.enabled,
      isDefault: parsed.data.isDefault,
      isFallback: parsed.data.isFallback,
      serviceTier: parsed.data.serviceTier,
      apiKey,
    });
    return Response.json({ ok: true });
  } catch (error) {
    if (uniqueConflict(error)) return denied("Only one default and one fallback can be selected", 409);
    if (error instanceof Error && /AI_CREDENTIALS_KEY/.test(error.message)) {
      return denied("Credential encryption is not configured", 503);
    }
    console.error(error);
    return denied("The provider could not be saved", 500);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  const removed = await removeProvider(gate.staff.userId, id);
  if (!removed) return denied("Provider was not found", 404);
  return Response.json({ ok: true });
}
