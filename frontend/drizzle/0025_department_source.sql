ALTER TABLE "departments" ADD COLUMN IF NOT EXISTS "source_id" text DEFAULT '' NOT NULL;
ALTER TABLE "departments" ADD COLUMN IF NOT EXISTS "source_kind" text DEFAULT '' NOT NULL;
