CREATE TABLE "staff_users" (
  "id" text PRIMARY KEY NOT NULL,
  "email" text NOT NULL,
  "full_name" text NOT NULL,
  "password_hash" text,
  "email_verified_at" timestamp with time zone,
  "google_sub" text,
  "role" text NOT NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE CASCADE,
  "disabled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "staff_users_role_check" CHECK ("role" IN ('owner', 'administrator', 'content_editor')),
  CONSTRAINT "staff_users_scope_check" CHECK (
    ("role" = 'owner' AND "store_id" IS NULL)
    OR ("role" IN ('administrator', 'content_editor') AND "store_id" IS NOT NULL)
  ),
  CONSTRAINT "staff_users_signin_check" CHECK ("password_hash" IS NOT NULL OR "google_sub" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "staff_users_email_lower_unique" ON "staff_users" (lower("email"));
--> statement-breakpoint
CREATE UNIQUE INDEX "staff_users_google_sub_unique" ON "staff_users" ("google_sub") WHERE "google_sub" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE "staff_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "user_agent" text NOT NULL DEFAULT '',
  "ip" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "staff_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX "staff_sessions_user_idx" ON "staff_sessions" ("user_id");
--> statement-breakpoint
CREATE TABLE "staff_password_resets" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "staff_password_resets_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "staff_email_verifications" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "staff_email_verifications_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "admin_audit_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "actor_id" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE SET NULL,
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL DEFAULT '',
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "admin_audit_logs_created_idx" ON "admin_audit_logs" ("created_at");
--> statement-breakpoint
CREATE TABLE "ai_providers" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "label" text NOT NULL,
  "endpoint" text NOT NULL DEFAULT '',
  "model" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "is_default" boolean NOT NULL DEFAULT false,
  "is_fallback" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_providers_kind_check" CHECK ("kind" IN ('gemini', 'openai', 'openai_compatible'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_providers_one_default" ON "ai_providers" ((COALESCE("store_id", 'platform'))) WHERE "is_default";
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_providers_one_fallback" ON "ai_providers" ((COALESCE("store_id", 'platform'))) WHERE "is_fallback";
--> statement-breakpoint
CREATE TABLE "ai_provider_credentials" (
  "provider_id" text PRIMARY KEY NOT NULL REFERENCES "ai_providers"("id") ON DELETE CASCADE,
  "ciphertext" text NOT NULL,
  "iv" text NOT NULL,
  "auth_tag" text NOT NULL,
  "key_version" integer NOT NULL DEFAULT 1,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_system_prompts" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE CASCADE,
  "body" text NOT NULL,
  "active" boolean NOT NULL DEFAULT false,
  "updated_by" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_system_prompts_one_active" ON "ai_system_prompts" ((COALESCE("store_id", 'platform'))) WHERE "active";
--> statement-breakpoint
CREATE TABLE "ai_studio_limits" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text REFERENCES "stores"("id") ON DELETE CASCADE,
  "max_colours" integer NOT NULL DEFAULT 5,
  "max_photos_per_colour" integer NOT NULL DEFAULT 7,
  "max_photos_per_product" integer NOT NULL DEFAULT 35,
  "max_image_bytes" integer NOT NULL DEFAULT 3145728,
  "max_concurrent_uploads" integer NOT NULL DEFAULT 5,
  "max_monthly_upload_bytes" bigint NOT NULL DEFAULT 2147483648,
  "max_storage_bytes" bigint NOT NULL DEFAULT 10737418240,
  "max_generations_per_hour" integer NOT NULL DEFAULT 20,
  "max_regenerations_per_hour" integer NOT NULL DEFAULT 3,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_studio_limits_scope_check" CHECK ("id" = 'platform' OR "store_id" IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO "ai_studio_limits" ("id") VALUES ('platform') ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
CREATE TABLE "ai_upload_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "staff_user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE RESTRICT,
  "status" text NOT NULL DEFAULT 'open',
  "selling_price_cents" integer NOT NULL,
  "additional_prompt" text NOT NULL DEFAULT '',
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_upload_sessions_status_check" CHECK ("status" IN ('open', 'ready', 'generated', 'saved', 'expired')),
  CONSTRAINT "ai_upload_sessions_price_check" CHECK ("selling_price_cents" > 0)
);
--> statement-breakpoint
CREATE INDEX "ai_upload_sessions_store_idx" ON "ai_upload_sessions" ("store_id", "created_at");
--> statement-breakpoint
CREATE TABLE "ai_upload_colours" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL REFERENCES "ai_upload_sessions"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "hex" text NOT NULL,
  "sort" integer NOT NULL,
  CONSTRAINT "ai_upload_colours_hex_check" CHECK ("hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_upload_colours_name_unique" ON "ai_upload_colours" ("session_id", lower("name"));
--> statement-breakpoint
CREATE TABLE "ai_upload_images" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL REFERENCES "ai_upload_sessions"("id") ON DELETE CASCADE,
  "colour_name" text NOT NULL,
  "sort" integer NOT NULL,
  "storage_key" text NOT NULL,
  "thumb_key" text NOT NULL,
  "mime_type" text NOT NULL,
  "byte_size" integer NOT NULL,
  "is_baseline" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_upload_images_mime_check" CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "ai_upload_images_size_check" CHECK ("byte_size" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_upload_images_one_baseline" ON "ai_upload_images" ("session_id") WHERE "is_baseline";
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_upload_images_storage_key_unique" ON "ai_upload_images" ("storage_key");
--> statement-breakpoint
CREATE TABLE "ai_upload_sizes" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL REFERENCES "ai_upload_sessions"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "sort" integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_upload_sizes_label_unique" ON "ai_upload_sizes" ("session_id", lower("label"));
--> statement-breakpoint
CREATE TABLE "ai_upload_stock" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL REFERENCES "ai_upload_sessions"("id") ON DELETE CASCADE,
  "colour_name" text NOT NULL,
  "size_label" text NOT NULL,
  "quantity" integer NOT NULL,
  "hidden" boolean NOT NULL DEFAULT false,
  CONSTRAINT "ai_upload_stock_quantity_check" CHECK ("quantity" >= 0),
  CONSTRAINT "ai_upload_stock_variant_unique" UNIQUE("session_id", "colour_name", "size_label")
);
--> statement-breakpoint
CREATE TABLE "ai_storage_ledger" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "staff_user_id" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "storage_key" text NOT NULL,
  "byte_size" integer NOT NULL,
  "kind" text NOT NULL,
  "session_id" text REFERENCES "ai_upload_sessions"("id") ON DELETE SET NULL,
  "product_id" text REFERENCES "products"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "released_at" timestamp with time zone,
  CONSTRAINT "ai_storage_ledger_kind_check" CHECK ("kind" IN ('original', 'catalogue', 'thumbnail')),
  CONSTRAINT "ai_storage_ledger_size_check" CHECK ("byte_size" > 0),
  CONSTRAINT "ai_storage_ledger_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE INDEX "ai_storage_ledger_store_created_idx" ON "ai_storage_ledger" ("store_id", "created_at");
--> statement-breakpoint
CREATE TABLE "ai_generation_jobs" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL REFERENCES "ai_upload_sessions"("id") ON DELETE CASCADE,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "staff_user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE RESTRICT,
  "baseline_image_id" text NOT NULL REFERENCES "ai_upload_images"("id") ON DELETE RESTRICT,
  "prompt_id" text REFERENCES "ai_system_prompts"("id") ON DELETE SET NULL,
  "requested_provider_id" text REFERENCES "ai_providers"("id") ON DELETE SET NULL,
  "provider_id" text REFERENCES "ai_providers"("id") ON DELETE SET NULL,
  "model" text NOT NULL DEFAULT '',
  "additional_prompt" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'pending',
  "error_category" text NOT NULL DEFAULT '',
  "error_message" text NOT NULL DEFAULT '',
  "fallback_used" boolean NOT NULL DEFAULT false,
  "attempt" integer NOT NULL DEFAULT 1,
  "idempotency_key" text NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "duration_ms" integer,
  "input_tokens" integer,
  "output_tokens" integer,
  "estimated_provider_cost_cents" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_generation_jobs_status_check" CHECK ("status" IN ('pending', 'processing', 'completed', 'failed')),
  CONSTRAINT "ai_generation_jobs_idempotency_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE INDEX "ai_generation_jobs_staff_created_idx" ON "ai_generation_jobs" ("staff_user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "ai_generation_jobs_session_idx" ON "ai_generation_jobs" ("session_id", "created_at");
--> statement-breakpoint
CREATE TABLE "ai_generation_results" (
  "job_id" text PRIMARY KEY NOT NULL REFERENCES "ai_generation_jobs"("id") ON DELETE CASCADE,
  "output" jsonb NOT NULL,
  "edited_output" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_product_links" (
  "job_id" text PRIMARY KEY NOT NULL REFERENCES "ai_generation_jobs"("id") ON DELETE CASCADE,
  "product_id" text NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "saved_by" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "saved_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_product_links_product_unique" UNIQUE("product_id")
);
