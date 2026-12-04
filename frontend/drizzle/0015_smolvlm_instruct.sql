UPDATE "ai_providers"
SET "model" = 'HuggingFaceTB/SmolVLM-Instruct', "updated_at" = now()
WHERE "kind" = 'local';
