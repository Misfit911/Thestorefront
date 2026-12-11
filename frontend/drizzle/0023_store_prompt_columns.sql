ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "store_prompt" text DEFAULT '' NOT NULL;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'shop_prompt'
  ) THEN
    UPDATE "stores" SET "store_prompt" = "shop_prompt" WHERE "store_prompt" = '' AND "shop_prompt" <> '';
  END IF;
END $$;

ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_shop_name" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_industry" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_country" text DEFAULT '' NOT NULL;
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "pending_plan" text DEFAULT '' NOT NULL;

ALTER TABLE "highlights" ADD COLUMN IF NOT EXISTS "category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '{}'::jsonb NOT NULL;
