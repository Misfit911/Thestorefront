import { ChannelsView } from "@/components/commerce/views";

export default async function SocialPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ChannelsView slug={slug} />;
}
