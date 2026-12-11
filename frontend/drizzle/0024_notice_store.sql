ALTER TABLE "platform_notices" ADD COLUMN IF NOT EXISTS "store_id" text;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY (c.conkey)
    WHERE t.relname = 'platform_notices' AND c.contype = 'f' AND a.attname = 'store_id'
  ) THEN
    ALTER TABLE "platform_notices"
      ADD CONSTRAINT "platform_notices_store_id_stores_id_fk"
      FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_notices' AND column_name = 'severity'
  ) THEN
    ALTER TABLE "platform_notices" ALTER COLUMN "severity" SET DEFAULT 'info';
  ELSE
    ALTER TABLE "platform_notices" ADD COLUMN "severity" text DEFAULT 'info' NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_notices' AND column_name = 'target'
  ) THEN
    ALTER TABLE "platform_notices" ALTER COLUMN "target" SET DEFAULT '';
  ELSE
    ALTER TABLE "platform_notices" ADD COLUMN "target" text DEFAULT '' NOT NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_notices' AND column_name = 'created_by'
  ) THEN
    ALTER TABLE "platform_notices" ADD COLUMN "created_by" text;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "platform_notices_store_idx" ON "platform_notices" ("store_id", "created_at");
