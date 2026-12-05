ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "delivery_providers" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "pickup_locations" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "sku" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "barcode" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "weight" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "seo_title" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "seo_description" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "marketing" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now() NOT NULL;
ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now() NOT NULL;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_provider" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "pickup_location_id" text;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "operation_key" text;
CREATE UNIQUE INDEX IF NOT EXISTS "channel_posts_operation_unique" ON "channel_posts" ("store_id", "operation_key");
CREATE TABLE IF NOT EXISTS "idempotency_records" (
  "id" text PRIMARY KEY,
  "idempotency_key" text NOT NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE CASCADE,
  "user_id" text DEFAULT '' NOT NULL,
  "operation" text NOT NULL,
  "fingerprint" text NOT NULL,
  "status" text NOT NULL,
  "response" jsonb,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "expires_at" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_records_scope_unique" ON "idempotency_records" ("store_id", "user_id", "operation", "idempotency_key");
