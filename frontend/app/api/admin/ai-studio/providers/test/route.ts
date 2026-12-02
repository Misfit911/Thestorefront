import { decryptSecret } from "@/lib/ai-studio/crypto";
import { providerFailureMessage } from "@/lib/ai-studio/fallback";
import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { createAiProvider } from "@/lib/ai-studio/providers";
import type { ProviderKind } from "@/lib/ai-studio/validators";
import { listProviders, providerSecret } from "@/lib/db/ai-studio";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { providerId?: string } | null;
  if (!body?.providerId) return denied("Choose a provider", 400);
  const provider = (await listProviders()).find((item) => item.id === body.providerId);
  if (!provider) return denied("Save the provider and its key first", 404);
  if (provider.kind === "local") return Response.json({ ok: true });
  if (!rateLimit(`provider-test:${gate.staff.userId}`, 10, 60 * 60 * 1000)) {
    return denied("Too many connection tests. Wait a while.", 429);
  }
  const row = await providerSecret(body.providerId);
  if (!row) return denied("Save the provider and its key first", 404);
  try {
    const apiKey = decryptSecret(row);
    const provider = await createAiProvider({
      kind: row.kind as ProviderKind,
      apiKey,
      model: row.model,
      endpoint: row.endpoint,
    });
    const result = await provider.testConnection();
    if (!result.ok) return Response.json({ ok: false, error: providerFailureMessage(result.category) });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && /AI_CREDENTIALS_KEY/.test(error.message)) {
      return denied("Credential encryption is not configured", 503);
    }
    console.error("provider test");
    return Response.json({ ok: false, error: providerFailureMessage("unknown") });
  }
}
