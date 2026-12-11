ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "industry" text DEFAULT 'apparel' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "country" text DEFAULT 'KE' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'KES' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "timezone" text DEFAULT 'Africa/Nairobi' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "store_prompt" text DEFAULT '' NOT NULL;

ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_shop_name" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_industry" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_country" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_plan" text DEFAULT '' NOT NULL;

ALTER TABLE "highlights" ADD COLUMN IF NOT EXISTS "category_name" text DEFAULT '' NOT NULL;

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '{}'::jsonb NOT NULL;

CREATE TABLE IF NOT EXISTS "platform_notices" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "platform_notices_store_idx" ON "platform_notices" ("store_id", "created_at");
