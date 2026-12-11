import { cookies } from "next/headers";
import { inArray } from "drizzle-orm";
import { ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { listPendingApplications } from "@/lib/db/queries";
import { db } from "@/lib/db";
import { platformNotices } from "@/lib/db/schema";

export const runtime = "nodejs";

export async function GET() {
  const jar = await cookies();
  const platform = await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value);
  if (!platform) return Response.json({ error: "Sign in to Studio first" }, { status: 401 });
  const [applications, notices] = await Promise.all([
    listPendingApplications(),
    db
      .select({ id: platformNotices.id })
      .from(platformNotices)
      .where(inArray(platformNotices.target, ["instagram", "application"])),
  ]);
  return Response.json({ count: applications.length + notices.length });
}
