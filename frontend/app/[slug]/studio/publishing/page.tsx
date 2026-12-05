import { ChannelsView } from "@/components/commerce/views";

export default async function PublishingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ChannelsView slug={slug} mode="publishing" />;
}
