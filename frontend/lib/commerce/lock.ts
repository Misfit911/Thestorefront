"use client";

import { useRef, useState } from "react";

export function useActionLocks() {
  const locks = useRef(new Set<string>());
  const keys = useRef(new Map<string, string>());
  const [pending, setPending] = useState<string | null>(null);

  function operationKey(name: string) {
    const existing = keys.current.get(name);
    if (existing) return existing;
    const created = crypto.randomUUID();
    keys.current.set(name, created);
    return created;
  }

  function clearKey(name: string) {
    keys.current.delete(name);
  }

  async function run(key: string, task: () => Promise<void>) {
    if (locks.current.has(key)) return;
    locks.current.add(key);
    setPending(key);
    try {
      await task();
    } finally {
      locks.current.delete(key);
      setPending((current) => (current === key ? null : current));
    }
  }

  return { pending, run, operationKey, clearKey, busy: (key: string) => pending === key };
}
