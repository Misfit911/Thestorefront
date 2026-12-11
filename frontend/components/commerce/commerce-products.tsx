"use client";

import { useRouter } from "next/navigation";
import { Products } from "@/app/admin/studio";
import type { StockAlert, StorefrontPayload } from "@/lib/types";

export function CommerceProducts({ slug, data, alerts }: { slug: string; data: StorefrontPayload; alerts: StockAlert[] }) {
  const router = useRouter();
  return <Products data={data} alerts={alerts} onStudio={() => router.push(`/${slug}/studio/product-studio`)} />;
}
