ALTER TABLE "stores" ADD COLUMN "ig_access_ciphertext" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "ig_access_iv" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "ig_access_auth_tag" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "fb_page_id" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "fb_page_link" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "fb_access_ciphertext" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "fb_access_iv" text NOT NULL DEFAULT '';
ALTER TABLE "stores" ADD COLUMN "fb_access_auth_tag" text NOT NULL DEFAULT '';

CREATE TABLE "store_connection_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"provider" text NOT NULL,
	"instagram_link" text NOT NULL DEFAULT '',
	"facebook_page_link" text NOT NULL DEFAULT '',
	"status" text NOT NULL DEFAULT 'pending',
	"seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "store_notice_reads" (
	"store_id" text NOT NULL,
	"notice_id" text NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_notice_reads_store_id_notice_id_pk" PRIMARY KEY("store_id","notice_id")
);

ALTER TABLE "store_connection_requests" ADD CONSTRAINT "store_connection_requests_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "store_notice_reads" ADD CONSTRAINT "store_notice_reads_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "store_notice_reads" ADD CONSTRAINT "store_notice_reads_notice_id_platform_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."platform_notices"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "store_connection_requests_store_idx" ON "store_connection_requests" ("store_id");
CREATE INDEX "store_connection_requests_status_idx" ON "store_connection_requests" ("status");
CREATE INDEX "store_notice_reads_store_idx" ON "store_notice_reads" ("store_id");
