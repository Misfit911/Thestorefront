/**
 * Protective concurrency cap for this Node.js instance only.
 * It is NOT an application-wide Gemini quota control: with N instances the
 * ceiling is N * MAX_CONCURRENT_GENERATIONS_PER_INSTANCE. Use a shared limiter
 * (e.g. PostgreSQL advisory locks) later only if a strict global cap is needed.
 */
export const MAX_CONCURRENT_GENERATIONS_PER_INSTANCE = Math.max(
  1,
  Number(process.env.MAX_CONCURRENT_GENERATIONS_PER_INSTANCE) || 6,
);

/**
 * A claimed job is leased for this long. Must exceed a single generation
 * attempt (180s) plus all backoffs and any provider fallback attempts.
 */
export const GENERATION_JOB_LEASE_MS = Math.max(
  60_000,
  Number(process.env.GENERATION_JOB_LEASE_MS) || 15 * 60 * 1000,
);

let active = 0;
const waiters: Array<() => void> = [];

function releaseSlot() {
  active -= 1;
  const next = waiters.shift();
  if (next) next();
}

function acquireSlot(): Promise<() => void> {
  if (active < MAX_CONCURRENT_GENERATIONS_PER_INSTANCE) {
    active += 1;
    return Promise.resolve(releaseSlot);
  }
  return new Promise((resolve) => {
    waiters.push(() => {
      active += 1;
      resolve(releaseSlot);
    });
  });
}

export async function withGenerationSlot<T>(task: () => Promise<T>): Promise<T> {
  const release = await acquireSlot();
  try {
    return await task();
  } finally {
    release();
  }
}

/** Diagnostic helpers used by tests. */
export function generationSlotState() {
  return { active, waiting: waiters.length, limit: MAX_CONCURRENT_GENERATIONS_PER_INSTANCE };
}
