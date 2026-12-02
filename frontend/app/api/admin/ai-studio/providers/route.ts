import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { providerInputSchema } from "@/lib/ai-studio/validators";
import { listProviders, saveProvider } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

function uniqueConflict(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /23505|unique/i.test(message);
}

export async function GET() {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  return Response.json({ providers: await listProviders() });
}

export async function POST(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const parsed = providerInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the provider details", 400);
  if (parsed.data.isDefault && parsed.data.isFallback) return denied("Choose a default or a fallback, not both on one provider", 400);
  try {
    const apiKey = parsed.data.kind === "local" ? undefined : parsed.data.apiKey?.trim() || undefined;
    const id = await saveProvider({ actorId: gate.staff.userId, ...parsed.data, apiKey });
    return Response.json({ ok: true, id });
  } catch (error) {
    if (uniqueConflict(error)) return denied("Only one default and one fallback can be selected", 409);
    if (error instanceof Error && /AI_CREDENTIALS_KEY/.test(error.message)) {
      return denied("Credential encryption is not configured", 503);
    }
    console.error(error);
    return denied("The provider could not be saved", 500);
  }
}
