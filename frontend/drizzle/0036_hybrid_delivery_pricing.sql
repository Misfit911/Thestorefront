-- Non-destructive hybrid delivery pricing with versioned zone rate cards
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "packaging_presets" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "default_packaging_weight_kg" double precision;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "handling_fee_cents" integer DEFAULT 0 NOT NULL;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "vat_rate_pct" double precision;

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "weight_kg" double precision;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "length_cm" double precision;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "width_cm" double precision;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "height_cm" double precision;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "shipping_category" text;

ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "weight_kg" double precision;
ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "length_cm" double precision;
ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "width_cm" double precision;
ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "height_cm" double precision;
ALTER TABLE "product_inventory" ADD COLUMN IF NOT EXISTS "shipping_category" text;

CREATE TABLE IF NOT EXISTS "delivery_rate_cards" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE cascade,
  "provider_id" text NOT NULL,
  "version" integer NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "currency" text NOT NULL,
  "source_filename" text DEFAULT '' NOT NULL,
  "imported_by" text,
  "effective_from" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "delivery_rate_cards_store_provider_version_unique" UNIQUE("store_id", "provider_id", "version")
);
CREATE INDEX IF NOT EXISTS "delivery_rate_cards_lookup_idx" ON "delivery_rate_cards" ("store_id", "provider_id", "status");

CREATE TABLE IF NOT EXISTS "delivery_rate_rows" (
  "id" text PRIMARY KEY NOT NULL,
  "rate_card_id" text NOT NULL REFERENCES "delivery_rate_cards"("id") ON DELETE cascade,
  "provider" text NOT NULL,
  "service" text NOT NULL,
  "origin_zone" text,
  "destination_zone" text NOT NULL,
  "min_weight_kg" double precision,
  "max_weight_kg" double precision NOT NULL,
  "base_price_cents" integer NOT NULL,
  "extra_per_kg_cents" integer,
  "fuel_surcharge_pct" double precision,
  "remote_surcharge_cents" integer,
  "vat_included" boolean NOT NULL,
  "currency" text NOT NULL,
  "max_length_cm" double precision,
  "max_length_girth_cm" double precision,
  "volumetric_divisor" double precision,
  "min_days" integer,
  "max_days" integer,
  "effective_from" text,
  "source_url" text
);
CREATE INDEX IF NOT EXISTS "delivery_rate_rows_card_idx" ON "delivery_rate_rows" ("rate_card_id");

CREATE TABLE IF NOT EXISTS "delivery_zone_cards" (
  "id" text PRIMARY KEY NOT NULL,
  "store_id" text NOT NULL REFERENCES "stores"("id") ON DELETE cascade,
  "provider_id" text NOT NULL,
  "version" integer NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "source_filename" text DEFAULT '' NOT NULL,
  "imported_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "delivery_zone_cards_store_provider_version_unique" UNIQUE("store_id", "provider_id", "version")
);
CREATE INDEX IF NOT EXISTS "delivery_zone_cards_lookup_idx" ON "delivery_zone_cards" ("store_id", "provider_id", "status");

CREATE TABLE IF NOT EXISTS "delivery_zones" (
  "id" text PRIMARY KEY NOT NULL,
  "zone_card_id" text NOT NULL REFERENCES "delivery_zone_cards"("id") ON DELETE cascade,
  "provider" text NOT NULL,
  "country" text DEFAULT '' NOT NULL,
  "county" text DEFAULT '' NOT NULL,
  "town_or_postcode_prefix" text DEFAULT '' NOT NULL,
  "destination_zone" text NOT NULL,
  "is_remote" boolean DEFAULT false NOT NULL
);
CREATE INDEX IF NOT EXISTS "delivery_zones_card_idx" ON "delivery_zones" ("zone_card_id");

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_service" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_card_id" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_card_version" integer;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_zone_card_id" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_zone_is_remote" boolean;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_actual_weight_kg" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_volumetric_weight_kg" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_chargeable_weight_kg" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_dimensions" jsonb;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_packaging_preset" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_is_estimated" boolean DEFAULT false NOT NULL;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_price_breakdown" jsonb;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_actual_weight_kg" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_length_cm" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_width_cm" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_height_cm" double precision;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_packaging_preset" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_courier" text;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_recalculated_fee_cents" integer;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_fee_diff_cents" integer;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "parcel_updated_at" timestamp with time zone;
