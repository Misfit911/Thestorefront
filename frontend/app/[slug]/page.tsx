import Link from "next/link";
import { notFound } from "next/navigation";
import { Storefront } from "@/components/storefront/storefront";
import { runDueAlerts } from "@/lib/alerts";
import { getStorefront } from "@/lib/db/queries";

export const revalidate = 60;
export const runtime = "nodejs";

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let result: Awaited<ReturnType<typeof getStorefront>> | null = null;
  let loadFailed = false;
  try {
    void runDueAlerts().catch(() => undefined);
    result = await getStorefront(slug);
  } catch (error) {
    console.error(error);
    loadFailed = true;
  }

  if (loadFailed) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-medium">Store</h1>
        <p className="mt-3 text-sm text-muted">This shop could not be opened.</p>
      </main>
    );
  }

  if (!result) notFound();
  if (!result.available) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-medium">{result.store.companyName}</h1>
        <p className="mt-3 text-sm text-muted">This store is not available.</p>
        <Link href="/shops" className="mt-6 text-sm underline underline-offset-4">
          All stores
        </Link>
      </main>
    );
  }

  const data = result.catalog;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Store",
    name: data.settings.companyName,
    currenciesAccepted: "KES",
    address: data.settings.pickupAddress,
  };

  return (
    <>
      <link rel="stylesheet" href={`/themes/${slug}.css`} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Storefront data={data} />
    </>
  );
}
