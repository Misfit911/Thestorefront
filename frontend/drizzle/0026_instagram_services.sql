ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "ig_user_ciphertext" text DEFAULT '' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "ig_user_iv" text DEFAULT '' NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "ig_user_auth_tag" text DEFAULT '' NOT NULL;
ALTER TABLE "stores" ALTER COLUMN "pickup_enabled" SET DEFAULT true;
ALTER TABLE "stores" ALTER COLUMN "delivery_enabled" SET DEFAULT true;
UPDATE "stores" SET "pickup_enabled" = true, "delivery_enabled" = true;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "listing_kind" text DEFAULT 'product' NOT NULL;
CREATE TABLE IF NOT EXISTS "service_enquiries" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE cascade,
  "product_id" text REFERENCES "products"("id") ON DELETE set null,
  "service_name" text DEFAULT '' NOT NULL,
  "full_name" text NOT NULL,
  "phone" text NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "service_enquiries_store_idx" ON "service_enquiries" ("store_id");
