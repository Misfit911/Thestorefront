import { redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { db } from "@/lib/db";
import { platformNotices, storeNoticeReads } from "@/lib/db/schema";
import { formatShopTime } from "@/lib/money";

export default async function AlertsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/alerts" />;
    }
    redirect("/studio");
  }
  let notices: Array<typeof platformNotices.$inferSelect> = [];
  try {
    notices = await db
      .select()
      .from(platformNotices)
      .where(
        and(
          eq(platformNotices.storeId, access.store.id),
          ne(platformNotices.target, "instagram"),
          ne(platformNotices.target, "connection_request"),
        ),
      )
      .orderBy(desc(platformNotices.createdAt));
  } catch (error) {
    logStudioError({ scope: "studio.page.alerts.list", slug, storeId: access.store.id }, error);
    return <StudioUnavailable slug={slug} path="/alerts" />;
  }

  // mark as read (clears system-notice dot) — best effort so a transient write failure never crashes the page
  if (notices.length > 0) {
    try {
      const now = new Date();
      await Promise.all(
        notices.map((notice) =>
          db
            .insert(storeNoticeReads)
            .values({ storeId: access.store.id, noticeId: notice.id, seenAt: now })
            .onConflictDoNothing(),
        ),
      );
    } catch (error) {
      logStudioError({ scope: "studio.page.alerts.markRead", slug, storeId: access.store.id }, error);
    }
  }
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
