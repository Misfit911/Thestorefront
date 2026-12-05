import { ProductsView } from "@/components/commerce/views";

export default async function ProductsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ProductsView slug={slug} />;
}
