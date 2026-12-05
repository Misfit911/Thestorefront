import { ActivityView } from "@/components/commerce/views";

export default async function ActivityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ActivityView slug={slug} />;
}
