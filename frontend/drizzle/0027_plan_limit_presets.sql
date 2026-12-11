ALTER TABLE "ai_studio_limits" DROP CONSTRAINT IF EXISTS "ai_studio_limits_scope_check";
--> statement-breakpoint
ALTER TABLE "ai_studio_limits" ADD CONSTRAINT "ai_studio_limits_scope_check" CHECK (
  "id" = 'platform' OR "id" LIKE 'plan:%' OR "store_id" IS NOT NULL
);
