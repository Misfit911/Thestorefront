ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "directory_visible" boolean DEFAULT true NOT NULL;
