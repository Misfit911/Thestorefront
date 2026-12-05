import { SettingsView } from "@/components/commerce/views";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <SettingsView slug={slug} />;
}