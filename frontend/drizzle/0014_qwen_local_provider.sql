UPDATE "ai_providers"
SET "model" = 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX', "updated_at" = now()
WHERE "kind" = 'local';
