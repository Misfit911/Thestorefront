"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function StudioErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Studio route error", { digest: error.digest ?? null });
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 py-12 text-center">
      <h1 className="text-xl font-semibold">This Studio page could not load</h1>
      <p className="mt-3 text-sm text-muted">
        Something went wrong while loading your shop data. Try again in a moment.
      </p>
      {error.digest ? (
        <p className="mt-2 text-xs text-muted">Reference: {error.digest}</p>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-ink px-5 py-2.5 text-sm text-canvas"
        >
          Try again
        </button>
        <Link href="/studio" className="rounded-full border border-line px-5 py-2.5 text-sm">
          Studio sign-in
        </Link>
      </div>
    </main>
  );
}
