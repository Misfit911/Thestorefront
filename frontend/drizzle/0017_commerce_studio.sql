ALTER TABLE "staff_users" DROP CONSTRAINT IF EXISTS "staff_users_scope_check";
--> statement-breakpoint
ALTER TABLE "staff_users" ADD CONSTRAINT "staff_users_scope_check" CHECK (
  ("role" = 'owner')
  OR ("role" IN ('administrator', 'content_editor') AND "store_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "ai_studio_batches" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "staff_user_id" text NOT NULL REFERENCES "staff_users"("id") ON DELETE RESTRICT,
  "status" text NOT NULL DEFAULT 'pending',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "ai_studio_batches_store_idx" ON "ai_studio_batches" ("store_id", "created_at");
--> statement-breakpoint
ALTER TABLE "ai_upload_sessions" ADD COLUMN "batch_id" text REFERENCES "ai_studio_batches"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "ai_upload_sessions" ADD COLUMN "sort" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "ai_upload_sessions" ADD COLUMN "seller_input" jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
CREATE TABLE "social_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "status" text NOT NULL DEFAULT 'disconnected',
  "account_name" text NOT NULL DEFAULT '',
  "external_id" text NOT NULL DEFAULT '',
  "ciphertext" text,
  "iv" text,
  "auth_tag" text,
  "connected_at" timestamp with time zone,
  CONSTRAINT "social_accounts_store_provider_unique" UNIQUE("store_id", "provider"),
  CONSTRAINT "social_accounts_provider_check" CHECK ("provider" IN ('instagram', 'facebook', 'x'))
);
--> statement-breakpoint
CREATE TABLE "channel_posts" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "product_id" text REFERENCES "products"("id") ON DELETE SET NULL,
  "provider" text NOT NULL,
  "status" text NOT NULL,
  "detail" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "channel_posts_store_idx" ON "channel_posts" ("store_id", "created_at");
--> statement-breakpoint
CREATE TABLE "ai_stock_proposals" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "product_id" text NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "color_name" text NOT NULL DEFAULT '',
  "size_label" text NOT NULL DEFAULT '',
  "previous_quantity" integer NOT NULL,
  "proposed_quantity" integer NOT NULL,
  "reason" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "requested_by" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "decided_by" text REFERENCES "staff_users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "decided_at" timestamp with time zone,
  CONSTRAINT "ai_stock_proposals_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX "ai_stock_proposals_store_idx" ON "ai_stock_proposals" ("store_id", "status");
