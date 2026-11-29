ALTER TABLE "highlights" ADD COLUMN IF NOT EXISTS "product_id" text;
DO $$ BEGIN
  ALTER TABLE "highlights" ADD CONSTRAINT "highlights_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
