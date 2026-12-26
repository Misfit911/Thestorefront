ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "delivery_estimate_config" jsonb;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_destination" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_zone" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_estimate_min_date" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_estimate_max_date" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_estimate_min_days" integer;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_estimate_max_days" integer;
