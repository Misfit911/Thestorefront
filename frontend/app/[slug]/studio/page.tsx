import { OverviewView } from "@/components/commerce/views";

export default async function StudioHomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <OverviewView slug={slug} />;
}
