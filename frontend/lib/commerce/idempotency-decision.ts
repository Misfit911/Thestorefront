export type IdempotencyRecordView = {
  status: string;
  fingerprint: string;
  response?: unknown;
};

export type IdempotencyReplay =
  | { action: "run" }
  | { action: "replay"; body: unknown }
  | { action: "mismatch" }
  | { action: "processing" }
  | { action: "failed"; body: unknown };

export function decideIdempotencyReplay(existing: IdempotencyRecordView | null, fingerprint: string): IdempotencyReplay {
  if (!existing) return { action: "run" };
  if (existing.fingerprint !== fingerprint) return { action: "mismatch" };
  if (existing.status === "completed") {
    if (existing.response != null) return { action: "replay", body: existing.response };
    return { action: "processing" };
  }
  if (existing.status === "processing") return { action: "processing" };
  if (existing.status === "failed") {
    return { action: "failed", body: existing.response ?? { error: "The operation failed" } };
  }
  return { action: "processing" };
}
