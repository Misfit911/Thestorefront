ALTER TABLE "ai_upload_sessions" DROP CONSTRAINT IF EXISTS "ai_upload_sessions_price_check";
--> statement-breakpoint
ALTER TABLE "ai_upload_sessions" ADD CONSTRAINT "ai_upload_sessions_price_check" CHECK ("selling_price_cents" >= 0);
