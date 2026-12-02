import { eq } from "drizzle-orm";
import { hashPassword } from "@/lib/passwords";
import { CUSTOMS_SLUG, CUSTOMS_STORE_ID } from "@/lib/stores";
import { writeThemeFile } from "@/lib/theme-file";
import { db } from "@/lib/db/index";
import { stores } from "@/lib/db/schema";

export async function ensureCustomsStore() {
  const [existing] = await db.select().from(stores).where(eq(stores.slug, CUSTOMS_SLUG)).limit(1);
  if (existing) return existing;
  const password = process.env.ADMIN_PASSWORD;
  const passwordHash = password ? await hashPassword(password) : null;
  await db
    .insert(stores)
    .values({
      id: CUSTOMS_STORE_ID,
      slug: CUSTOMS_SLUG,
      companyName: "Customs Kenya",
      logo: "/customs_kenya_logo.png",
      description: "Customs Kenya connects shoppers with curated thrift fashion and rare finds from shops across Kenya.",
      socialUrl: "",
      announcement: "Stock is updated daily by the shops that list it.\nPay electronically to guarantee an order.",
      pickupAddress: "Collect from the shop where the item is listed.",
      location: "Nairobi, Kenya",
      locationUrl: "",
      deliveryFeeCents: 0,
      freeDeliveryThresholdCents: 0,
      subscriptionStatus: "active",
      adminAccessEnabled: true,
      passwordHash,
      phone: "254704416016",
      email: "customsnairobi@gmail.com",
      plan: "custom",
      pickupEnabled: true,
      deliveryEnabled: true,
    })
    .onConflictDoNothing();
  await writeThemeFile(CUSTOMS_SLUG);
  const [created] = await db.select().from(stores).where(eq(stores.slug, CUSTOMS_SLUG)).limit(1);
  return created ?? null;
}
