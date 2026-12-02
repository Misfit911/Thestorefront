const inflight = new Map<string, number>();

export function beginUpload(userId: string, limit: number) {
  const current = inflight.get(userId) ?? 0;
  if (current >= limit) return false;
  inflight.set(userId, current + 1);
  return true;
}

export function endUpload(userId: string) {
  const current = inflight.get(userId) ?? 1;
  if (current <= 1) inflight.delete(userId);
  else inflight.set(userId, current - 1);
}

const tails = new Map<string, Promise<unknown>>();

export function enqueueSession<T>(sessionId: string, task: () => Promise<T>) {
  const previous = tails.get(sessionId) ?? Promise.resolve();
  const run = previous.then(task, task);
  tails.set(sessionId, run.then(() => undefined, () => undefined));
  return run;
}
