import Link from "next/link";

export function StudioUnavailable({ slug, path = "" }: { slug: string; path?: string }) {
  const safePath = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const retryHref = `/${encodeURIComponent(slug)}/studio${safePath}`;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Studio is temporarily unavailable</h1>
      <p className="mt-3 text-sm text-muted">
        We could not connect to load this shop right now. Wait a moment and refresh the page.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <a href={retryHref} className="rounded-full bg-ink px-5 py-2.5 text-sm text-canvas">
          Retry
        </a>
        <Link href="/studio" className="rounded-full border border-line px-5 py-2.5 text-sm">
          Back to Studio sign-in
        </Link>
      </div>
    </main>
  );
}
