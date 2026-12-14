DELETE FROM "ai_providers" WHERE "kind" = 'local';
--> statement-breakpoint
ALTER TABLE "ai_providers" DROP CONSTRAINT "ai_providers_kind_check";
--> statement-breakpoint
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_kind_check" CHECK ("kind" IN ('gemini', 'openai', 'openai_compatible'));
