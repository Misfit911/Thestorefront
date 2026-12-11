import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CommerceShell } from "@/components/commerce/shell";
import { requireCommerce } from "@/lib/commerce/access";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { manifest: `/api/manifest?start=/${slug}/studio` };
}

export default async function StudioLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  return (
    <CommerceShell
      slug={slug}
      industry={access.store.industry}
      catalogueReady={access.store.catalogueReady}
    >
      {children}
    </CommerceShell>
  );
}
