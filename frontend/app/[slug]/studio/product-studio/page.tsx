import { ProductWizard } from "@/components/commerce/wizard";

export default async function ProductStudioPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ batch?: string }> }) {
  const { slug } = await params;
  const query = await searchParams;
  return <ProductWizard slug={slug} initialBatch={query.batch} />;
}
