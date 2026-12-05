import { CommerceShell } from "@/components/commerce/shell";

export default async function StudioLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <CommerceShell slug={slug}>{children}</CommerceShell>;
}
