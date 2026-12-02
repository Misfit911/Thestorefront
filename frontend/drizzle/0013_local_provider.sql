ALTER TABLE "ai_providers" DROP CONSTRAINT "ai_providers_kind_check";
--> statement-breakpoint
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_kind_check" CHECK ("kind" IN ('gemini', 'openai', 'openai_compatible', 'local'));
--> statement-breakpoint
UPDATE "ai_providers" SET "is_fallback" = false, "updated_at" = now() WHERE "store_id" IS NULL AND "is_fallback" = true;
--> statement-breakpoint
UPDATE "ai_providers" SET "is_default" = false, "is_fallback" = true, "enabled" = true, "updated_at" = now()
WHERE "id" = (
  SELECT "id" FROM "ai_providers"
  WHERE "store_id" IS NULL AND "kind" = 'gemini'
  ORDER BY "is_default" DESC, "updated_at" DESC
  LIMIT 1
);
--> statement-breakpoint
UPDATE "ai_providers" SET "is_default" = false, "updated_at" = now()
WHERE "store_id" IS NULL AND "is_default" = true AND "kind" <> 'local';
--> statement-breakpoint
INSERT INTO "ai_providers" ("id", "store_id", "kind", "label", "endpoint", "model", "enabled", "is_default", "is_fallback")
SELECT 'local-smolvlm-500m', NULL, 'local', 'On this computer', '', 'HuggingFaceTB/SmolVLM-500M-Instruct', true, true, false
WHERE NOT EXISTS (
  SELECT 1 FROM "ai_providers" WHERE "store_id" IS NULL AND "kind" = 'local'
);
