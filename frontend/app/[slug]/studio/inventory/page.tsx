import { InventoryView } from "@/components/commerce/views";

export default async function InventoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <InventoryView slug={slug} />;
}
