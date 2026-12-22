ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "service_meta" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "order_kind" text DEFAULT 'product' NOT NULL;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "booking_meta" jsonb;
CREATE INDEX IF NOT EXISTS "orders_store_kind_idx" ON "orders" ("store_id", "order_kind");
