ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tags" text[] DEFAULT '{}' NOT NULL;
ALTER TABLE "ai_upload_images" ADD COLUMN IF NOT EXISTS "model_key" text;
