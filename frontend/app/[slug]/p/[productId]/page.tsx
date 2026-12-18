import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Storefront } from "@/components/storefront/storefront";
import { runDueAlerts } from "@/lib/alerts";
import { getStorefront } from "@/lib/db/queries";
import { productShareCopy } from "@/lib/product-meta";
import { absoluteImageUrl, absoluteUrl, productPath } from "@/lib/site";

export const revalidate = 60;
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ slug: string; productId: string }> }): Promise<Metadata> {
  const { slug, productId } = await params;
  const result = await getStorefront(slug).catch(() => null);
  if (!result) return { title: { absolute: "Product" } };
  const product = result.catalog.products.find((item) => item.id === productId);
  if (!product) return { title: { absolute: result.catalog.settings.companyName } };
  const copy = productShareCopy(product, result.catalog.settings);
  const image = absoluteImageUrl(product.images[0]?.image);
  const url = absoluteUrl(productPath(slug, productId));
  return {
    title: { absolute: copy.title },
    description: copy.description,
    alternates: { canonical: url },
    openGraph: {
      title: copy.title,
      description: copy.description,
      url,
      siteName: result.catalog.settings.companyName,
      images: image ? [{ url: image }] : undefined,
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string; productId: string }> }) {
  const { slug, productId } = await params;
  let result: Awaited<ReturnType<typeof getStorefront>> | null = null;
  let loadFailed = false;
  try {
    void runDueAlerts().catch(() => undefined);
    result = await getStorefront(slug);
  } catch (error) {
    console.error(error);
    loadFailed = true;
  }

  if (loadFailed || !result) notFound();
  const product = result.catalog.products.find((item) => item.id === productId);
  if (!result.available || !product) notFound();
  const data = result.catalog;
  const copy = productShareCopy(product, data.settings);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: copy.description,
    image: absoluteImageUrl(product.images[0]?.image) || undefined,
    url: absoluteUrl(productPath(slug, productId)),
    offers: {
      "@type": "Offer",
      priceCurrency: data.settings.currency === "GBP" ? "GBP" : "KES",
      price: (product.priceCents / 100).toFixed(2),
      availability: "https://schema.org/InStock",
    },
  };

  return (
    <>
      <meta property="og:type" content="product" />
      <link rel="stylesheet" href={`/themes/${slug}.css`} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Storefront data={data} initialProductId={productId} />
    </>
  );
}
