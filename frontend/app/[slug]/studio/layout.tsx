import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CommerceShell } from "@/components/commerce/shell";
import { requireCommerce } from "@/lib/commerce/access";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { manifest: `/api/manifest?start=/${slug}/studio` };
}

export default async function StudioLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return (
        <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
          <h1 className="text-2xl font-semibold">Studio is temporarily unavailable</h1>
          <p className="mt-3 text-sm text-muted">We could not connect to load this shop right now. Wait a moment and refresh the page.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a href={`/${encodeURIComponent(slug)}/studio`} className="rounded-full bg-ink px-5 py-2.5 text-sm text-canvas">
              Retry
            </a>
            <Link href="/studio" className="rounded-full border border-line px-5 py-2.5 text-sm">
              Back to Studio sign-in
            </Link>
          </div>
        </main>
      );
    }
    redirect("/studio");
  }
  return (
    <CommerceShell
      slug={slug}
      industry={access.store.industry}
      catalogueReady={access.store.catalogueReady}
    >
      {children}
    </CommerceShell>
  );
}
