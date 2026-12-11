import { redirect } from "next/navigation";
import { requireCommerce } from "@/lib/commerce/access";
import { db } from "@/lib/db";
import { platformNotices } from "@/lib/db/schema";
import { and, desc, eq, ne } from "drizzle-orm";
import { formatShopTime } from "@/lib/money";

export default async function AlertsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const notices = await db.select().from(platformNotices).where(and(eq(platformNotices.storeId, access.store.id), ne(platformNotices.target, "instagram"))).orderBy(desc(platformNotices.createdAt));
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">System notices</h1>
      {notices.length === 0 ? <p className="text-sm text-muted">No notices yet.</p> : null}
      <ul className="space-y-2">
        {notices.map((notice) => (
          <li key={notice.id} className="rounded-xl border border-line p-3">
            <p className="text-sm font-medium">{notice.title}</p>
            <p className="mt-1 whitespace-pre-line text-sm">{notice.body}</p>
            <p className="mt-2 text-xs text-muted">{formatShopTime(notice.createdAt, access.store.timezone)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
