ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "social_captions" jsonb DEFAULT '{}'::jsonb NOT NULL;
