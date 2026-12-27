import { sql } from "drizzle-orm";
import { bigint, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique } from "drizzle-orm/pg-core";

export { subscribers } from "@/lib/db/subscribers-table";

export const platformSettings = pgTable("platform_settings", {
  id: text("id").primaryKey().default("platform"),
  companyName: text("company_name").notNull(),
  logo: text("logo").notNull(),
});

export const stores = pgTable("stores", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  companyName: text("company_name").notNull(),
  logo: text("logo").notNull(),
  description: text("description").notNull().default(""),
  socialUrl: text("social_url").notNull().default(""),
  announcement: text("announcement").notNull(),
  pickupAddress: text("pickup_address").notNull(),
  deliveryFeeCents: integer("delivery_fee_cents").notNull(),
  freeDeliveryThresholdCents: integer("free_delivery_threshold_cents").notNull(),
  subscriptionStatus: text("subscription_status").notNull().default("trial"),
  adminAccessEnabled: boolean("admin_access_enabled").notNull().default(true),
  directoryVisible: boolean("directory_visible").notNull().default(true),
  passwordHash: text("password_hash"),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  location: text("location").notNull().default(""),
  locationUrl: text("location_url").notNull().default(""),
  hoursDays: text("hours_days").notNull().default("mon,tue,wed,thu,fri,sat"),
  hoursOpen: text("hours_open").notNull().default("09:00"),
  hoursClose: text("hours_close").notNull().default("18:00"),
  plan: text("plan").notNull().default("custom"),
  industry: text("industry").notNull().default("apparel"),
  country: text("country").notNull().default("KE"),
  currency: text("currency").notNull().default("KES"),
  timezone: text("timezone").notNull().default("Africa/Nairobi"),
  storePrompt: text("store_prompt").notNull().default(""),
  catalogueReady: boolean("catalogue_ready").notNull().default(true),
  igUserCiphertext: text("ig_user_ciphertext").notNull().default(""),
  igUserIv: text("ig_user_iv").notNull().default(""),
  igUserAuthTag: text("ig_user_auth_tag").notNull().default(""),
  igAccessCiphertext: text("ig_access_ciphertext").notNull().default(""),
  igAccessIv: text("ig_access_iv").notNull().default(""),
  igAccessAuthTag: text("ig_access_auth_tag").notNull().default(""),
  fbPageId: text("fb_page_id").notNull().default(""),
  fbPageLink: text("fb_page_link").notNull().default(""),
  fbAccessCiphertext: text("fb_access_ciphertext").notNull().default(""),
  fbAccessIv: text("fb_access_iv").notNull().default(""),
  fbAccessAuthTag: text("fb_access_auth_tag").notNull().default(""),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  setupPaid: boolean("setup_paid").notNull().default(false),
  registrationNumber: text("registration_number").notNull().default(""),
  identificationDetails: text("identification_details").notNull().default(""),
  taxDetails: text("tax_details").notNull().default(""),
  pickupEnabled: boolean("pickup_enabled").notNull().default(true),
  deliveryEnabled: boolean("delivery_enabled").notNull().default(true),
  mtaaniEnabled: boolean("mtaani_enabled").notNull().default(false),
  mtaaniAccount: text("mtaani_account").notNull().default(""),
  mtaaniPoints: jsonb("mtaani_points").notNull().default([]),
  vatInclusiveLabel: boolean("vat_inclusive_label").notNull().default(false),
  mpesaShortcode: text("mpesa_shortcode").notNull().default(""),
  mpesaPasskey: text("mpesa_passkey").notNull().default(""),
  mpesaConsumerKey: text("mpesa_consumer_key").notNull().default(""),
  mpesaConsumerSecret: text("mpesa_consumer_secret").notNull().default(""),
  stripePublishableKey: text("stripe_publishable_key").notNull().default(""),
  stripeSecretKey: text("stripe_secret_key").notNull().default(""),
  deliveryProviders: jsonb("delivery_providers").notNull().default([]),
  pickupLocations: jsonb("pickup_locations").notNull().default([]),
  deliveryEstimateConfig: jsonb("delivery_estimate_config"),
  packagingPresets: jsonb("packaging_presets").notNull().default([]),
  defaultPackagingWeightKg: doublePrecision("default_packaging_weight_kg"),
  handlingFeeCents: integer("handling_fee_cents").notNull().default(0),
  vatRatePct: doublePrecision("vat_rate_pct"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const storeApplications = pgTable("store_applications", {
  id: text("id").primaryKey(),
  plan: text("plan").notNull(),
  businessName: text("business_name").notNull(),
  location: text("location").notNull(),
  phone: text("phone").notNull(),
  socialUrl: text("social_url").notNull(),
  email: text("email").notNull().default(""),
  extraSocials: text("extra_socials").notNull().default(""),
  hoursDays: text("hours_days").notNull().default("mon,tue,wed,thu,fri,sat"),
  hoursOpen: text("hours_open").notNull().default("09:00"),
  hoursClose: text("hours_close").notNull().default("18:00"),
  registrationNumber: text("registration_number").notNull().default(""),
  identificationDetails: text("identification_details").notNull().default(""),
  taxDetails: text("tax_details").notNull().default(""),
  status: text("status").notNull().default("pending"),
  storeId: text("store_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const footerItems = pgTable("footer_items", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("text"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  sort: integer("sort").notNull(),
});

export const helpItems = pgTable("help_items", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  sort: integer("sort").notNull(),
});

export const stockAlerts = pgTable(
  "stock_alerts",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull(),
    colorName: text("color_name").notNull().default(""),
    sizeLabel: text("size_label").notNull().default(""),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("stock_alerts_variant_unique").on(table.productId, table.colorName, table.sizeLabel)],
);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: text("id").primaryKey(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  orderId: text("order_id"),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pushQueue = pgTable("push_queue", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  url: text("url").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const departments = pgTable(
  "departments",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    sort: integer("sort").notNull(),
    sourceId: text("source_id").notNull().default(""),
    sourceKind: text("source_kind").notNull().default(""),
  },
  (table) => [unique("departments_store_slug_unique").on(table.storeId, table.slug)],
);

export const heroes = pgTable("heroes", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  slot: text("slot").notNull(),
  department: text("department"),
  sort: integer("sort").notNull().default(0),
  eyebrow: text("eyebrow").notNull(),
  headline: text("headline").notNull(),
  image: text("image").notNull(),
  buttonLabel: text("button_label").notNull().default("Shop"),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  department: text("department").notNull(),
  sort: integer("sort").notNull(),
});

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  subtitle: text("subtitle").notNull(),
  description: text("description").notNull(),
  deliveryReturns: text("delivery_returns").notNull(),
  priceCents: integer("price_cents").notNull(),
  compareAtPriceCents: integer("compare_at_price_cents"),
  badge: text("badge"),
  gender: text("gender").notNull(),
  kids: boolean("kids").notNull().default(false),
  active: boolean("active").notNull().default(true),
  membersOnly: boolean("members_only").notNull().default(false),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  sku: text("sku").notNull().default(""),
  barcode: text("barcode").notNull().default(""),
  weight: text("weight").notNull().default(""),
  weightKg: doublePrecision("weight_kg"),
  lengthCm: doublePrecision("length_cm"),
  widthCm: doublePrecision("width_cm"),
  heightCm: doublePrecision("height_cm"),
  shippingCategory: text("shipping_category"),
  seoTitle: text("seo_title").notNull().default(""),
  seoDescription: text("seo_description").notNull().default(""),
  marketing: text("marketing").notNull().default(""),
  socialCaptions: jsonb("social_captions").notNull().default(sql`'{}'::jsonb`),
  details: jsonb("details").notNull().default(sql`'{}'::jsonb`),
  listingKind: text("listing_kind").notNull().default("product"),
  serviceMeta: jsonb("service_meta").notNull().default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("products_store_idx").on(table.storeId)]);

export const highlights = pgTable("highlights", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  image: text("image").notNull(),
  sort: integer("sort").notNull(),
  productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
  categoryName: text("category_name").notNull().default(""),
});

export const productDepartments = pgTable(
  "product_departments",
  {
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    department: text("department").notNull(),
    category: text("category").notNull(),
  },
  (table) => [primaryKey({ columns: [table.productId, table.department, table.category] })],
);

export const productColors = pgTable("product_colors", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  hex: text("hex").notNull(),
  sort: integer("sort").notNull(),
});

export const productSizes = pgTable("product_sizes", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  sort: integer("sort").notNull(),
  inStock: boolean("in_stock").notNull().default(true),
});

export const productInventory = pgTable(
  "product_inventory",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    colorName: text("color_name").notNull().default(""),
    sizeLabel: text("size_label").notNull().default(""),
    quantity: integer("quantity").notNull().default(0),
    hidden: boolean("hidden").notNull().default(false),
    weightKg: doublePrecision("weight_kg"),
    lengthCm: doublePrecision("length_cm"),
    widthCm: doublePrecision("width_cm"),
    heightCm: doublePrecision("height_cm"),
    shippingCategory: text("shipping_category"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("product_inventory_variant_unique").on(table.productId, table.colorName, table.sizeLabel)],
);

export const productImages = pgTable("product_images", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  colorId: text("color_id").references(() => productColors.id, { onDelete: "set null" }),
  image: text("image").notNull(),
  alt: text("alt").notNull().default(""),
  sort: integer("sort").notNull(),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  orderNumber: text("order_number").notNull().unique(),
  status: text("status").notNull(),
  statusDetail: text("status_detail"),
  paymentMethod: text("payment_method").notNull(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  fulfillment: text("fulfillment").notNull(),
  area: text("area"),
  street: text("street"),
  note: text("note"),
  pickupAddress: text("pickup_address"),
  deliveryProvider: text("delivery_provider"),
  deliveryProviderName: text("delivery_provider_name"),
  pickupLocationId: text("pickup_location_id"),
  pickupPointId: text("pickup_point_id"),
  pickupPointName: text("pickup_point_name"),
  pickupPointAddress: text("pickup_point_address"),
  deliveryDestination: text("delivery_destination"),
  deliveryZone: text("delivery_zone"),
  deliveryEstimateLabel: text("delivery_estimate_label"),
  deliveryEstimateMinDate: text("delivery_estimate_min_date"),
  deliveryEstimateMaxDate: text("delivery_estimate_max_date"),
  deliveryEstimateMinDays: integer("delivery_estimate_min_days"),
  deliveryEstimateMaxDays: integer("delivery_estimate_max_days"),
  deliveryLat: doublePrecision("delivery_lat"),
  deliveryLng: doublePrecision("delivery_lng"),
  deliveryBuilding: text("delivery_building"),
  deliveryInstructions: text("delivery_instructions"),
  vatInclusiveLabel: boolean("vat_inclusive_label").notNull().default(false),
  deliveryService: text("delivery_service"),
  deliveryRateCardId: text("delivery_rate_card_id"),
  deliveryRateCardVersion: integer("delivery_rate_card_version"),
  deliveryZoneCardId: text("delivery_zone_card_id"),
  deliveryZoneIsRemote: boolean("delivery_zone_is_remote"),
  deliveryActualWeightKg: doublePrecision("delivery_actual_weight_kg"),
  deliveryVolumetricWeightKg: doublePrecision("delivery_volumetric_weight_kg"),
  deliveryChargeableWeightKg: doublePrecision("delivery_chargeable_weight_kg"),
  deliveryDimensions: jsonb("delivery_dimensions"),
  deliveryPackagingPreset: text("delivery_packaging_preset"),
  deliveryIsEstimated: boolean("delivery_is_estimated").notNull().default(false),
  deliveryPriceBreakdown: jsonb("delivery_price_breakdown"),
  parcelActualWeightKg: doublePrecision("parcel_actual_weight_kg"),
  parcelLengthCm: doublePrecision("parcel_length_cm"),
  parcelWidthCm: doublePrecision("parcel_width_cm"),
  parcelHeightCm: doublePrecision("parcel_height_cm"),
  parcelPackagingPreset: text("parcel_packaging_preset"),
  parcelCourier: text("parcel_courier"),
  parcelRecalculatedFeeCents: integer("parcel_recalculated_fee_cents"),
  parcelFeeDiffCents: integer("parcel_fee_diff_cents"),
  parcelUpdatedAt: timestamp("parcel_updated_at", { withTimezone: true }),
  subtotalCents: integer("subtotal_cents").notNull(),
  deliveryFeeCents: integer("delivery_fee_cents").notNull(),
  totalCents: integer("total_cents").notNull(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  mpesaCheckoutRequestId: text("mpesa_checkout_request_id"),
  mpesaMerchantRequestId: text("mpesa_merchant_request_id"),
  mpesaReceipt: text("mpesa_receipt"),
  inventoryHeld: boolean("inventory_held").notNull().default(false),
  orderKind: text("order_kind").notNull().default("product"),
  bookingMeta: jsonb("booking_meta"),
  remindedOn: text("reminded_on"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("orders_store_kind_idx").on(table.storeId, table.orderKind)]);

export const members = pgTable(
  "members",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("members_store_email_unique").on(table.storeId, table.email)],
);

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: text("product_id"),
  name: text("name").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  size: text("size"),
  color: text("color"),
  unitPriceCents: integer("unit_price_cents").notNull(),
  quantity: integer("quantity").notNull(),
  image: text("image").notNull().default(""),
});

export const staffUsers = pgTable("staff_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  fullName: text("full_name").notNull(),
  passwordHash: text("password_hash"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  googleSub: text("google_sub"),
  role: text("role").notNull(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  pendingShopName: text("pending_shop_name").notNull().default(""),
  pendingIndustry: text("pending_industry").notNull().default(""),
  pendingCountry: text("pending_country").notNull().default(""),
  pendingPlan: text("pending_plan").notNull().default(""),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staffSessions = pgTable("staff_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  userAgent: text("user_agent").notNull().default(""),
  ip: text("ip").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staffPasswordResets = pgTable("staff_password_resets", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staffEmailVerifications = pgTable("staff_email_verifications", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminAuditLogs = pgTable("admin_audit_logs", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").references(() => staffUsers.id, { onDelete: "set null" }),
  storeId: text("store_id").references(() => stores.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull().default(""),
  metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiProviders = pgTable("ai_providers", {
  id: text("id").primaryKey(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  endpoint: text("endpoint").notNull().default(""),
  model: text("model").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  isFallback: boolean("is_fallback").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiProviderCredentials = pgTable("ai_provider_credentials", {
  providerId: text("provider_id")
    .primaryKey()
    .references(() => aiProviders.id, { onDelete: "cascade" }),
  ciphertext: text("ciphertext").notNull(),
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  keyVersion: integer("key_version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiSystemPrompts = pgTable("ai_system_prompts", {
  id: text("id").primaryKey(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(false),
  updatedBy: text("updated_by").references(() => staffUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiStudioLimits = pgTable("ai_studio_limits", {
  id: text("id").primaryKey(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  maxColours: integer("max_colours").notNull().default(5),
  maxPhotosPerColour: integer("max_photos_per_colour").notNull().default(7),
  maxPhotosPerProduct: integer("max_photos_per_product").notNull().default(35),
  maxImageBytes: integer("max_image_bytes").notNull().default(3145728),
  maxConcurrentUploads: integer("max_concurrent_uploads").notNull().default(5),
  maxMonthlyUploadBytes: bigint("max_monthly_upload_bytes", { mode: "number" }).notNull().default(2147483648),
  maxStorageBytes: bigint("max_storage_bytes", { mode: "number" }).notNull().default(10737418240),
  maxGenerationsPerHour: integer("max_generations_per_hour").notNull().default(20),
  maxRegenerationsPerHour: integer("max_regenerations_per_hour").notNull().default(3),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiStudioBatches = pgTable("ai_studio_batches", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const aiUploadSessions = pgTable("ai_upload_sessions", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "restrict" }),
  batchId: text("batch_id").references(() => aiStudioBatches.id, { onDelete: "set null" }),
  sort: integer("sort").notNull().default(0),
  status: text("status").notNull().default("open"),
  sellingPriceCents: integer("selling_price_cents").notNull(),
  additionalPrompt: text("additional_prompt").notNull().default(""),
  sellerInput: jsonb("seller_input").notNull().default({}),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiUploadColours = pgTable("ai_upload_colours", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => aiUploadSessions.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  hex: text("hex").notNull(),
  sort: integer("sort").notNull(),
});

export const aiUploadImages = pgTable("ai_upload_images", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => aiUploadSessions.id, { onDelete: "cascade" }),
  colourName: text("colour_name").notNull(),
  sort: integer("sort").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  thumbKey: text("thumb_key").notNull(),
  modelKey: text("model_key"),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  isBaseline: boolean("is_baseline").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiUploadSizes = pgTable("ai_upload_sizes", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => aiUploadSessions.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  sort: integer("sort").notNull(),
});

export const aiUploadStock = pgTable(
  "ai_upload_stock",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => aiUploadSessions.id, { onDelete: "cascade" }),
    colourName: text("colour_name").notNull(),
    sizeLabel: text("size_label").notNull(),
    quantity: integer("quantity").notNull(),
    hidden: boolean("hidden").notNull().default(false),
  },
  (table) => [unique("ai_upload_stock_variant_unique").on(table.sessionId, table.colourName, table.sizeLabel)],
);

export const platformNotices = pgTable("platform_notices", {
  id: text("id").primaryKey(),
  storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  severity: text("severity").notNull().default("info"),
  target: text("target").notNull().default(""),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const storeConnectionRequests = pgTable("store_connection_requests", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // instagram | facebook
  instagramLink: text("instagram_link").notNull().default(""),
  facebookPageLink: text("facebook_page_link").notNull().default(""),
  status: text("status").notNull().default("pending"),
  seenAt: timestamp("seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const storeNoticeReads = pgTable(
  "store_notice_reads",
  {
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    noticeId: text("notice_id")
      .notNull()
      .references(() => platformNotices.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.storeId, table.noticeId] })],
);

export const aiStorageLedger = pgTable("ai_storage_ledger", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  staffUserId: text("staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
  storageKey: text("storage_key").notNull().unique(),
  byteSize: integer("byte_size").notNull(),
  kind: text("kind").notNull(),
  sessionId: text("session_id").references(() => aiUploadSessions.id, { onDelete: "set null" }),
  productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp("released_at", { withTimezone: true }),
});

export const aiGenerationJobs = pgTable("ai_generation_jobs", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => aiUploadSessions.id, { onDelete: "cascade" }),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "restrict" }),
  baselineImageId: text("baseline_image_id")
    .notNull()
    .references(() => aiUploadImages.id, { onDelete: "restrict" }),
  promptId: text("prompt_id").references(() => aiSystemPrompts.id, { onDelete: "set null" }),
  requestedProviderId: text("requested_provider_id").references(() => aiProviders.id, { onDelete: "set null" }),
  providerId: text("provider_id").references(() => aiProviders.id, { onDelete: "set null" }),
  model: text("model").notNull().default(""),
  additionalPrompt: text("additional_prompt").notNull().default(""),
  status: text("status").notNull().default("pending"),
  errorCategory: text("error_category").notNull().default(""),
  errorMessage: text("error_message").notNull().default(""),
  fallbackUsed: boolean("fallback_used").notNull().default(false),
  attempt: integer("attempt").notNull().default(1),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  durationMs: integer("duration_ms"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  estimatedProviderCostCents: integer("estimated_provider_cost_cents"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiGenerationResults = pgTable("ai_generation_results", {
  jobId: text("job_id")
    .primaryKey()
    .references(() => aiGenerationJobs.id, { onDelete: "cascade" }),
  output: jsonb("output").notNull(),
  editedOutput: jsonb("edited_output"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiProductLinks = pgTable("ai_product_links", {
  jobId: text("job_id")
    .primaryKey()
    .references(() => aiGenerationJobs.id, { onDelete: "cascade" }),
  productId: text("product_id")
    .notNull()
    .unique()
    .references(() => products.id, { onDelete: "cascade" }),
  savedBy: text("saved_by").references(() => staffUsers.id, { onDelete: "set null" }),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
});

export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    status: text("status").notNull().default("disconnected"),
    accountName: text("account_name").notNull().default(""),
    externalId: text("external_id").notNull().default(""),
    ciphertext: text("ciphertext"),
    iv: text("iv"),
    authTag: text("auth_tag"),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
  },
  (table) => [unique("social_accounts_store_provider_unique").on(table.storeId, table.provider)],
);

export const channelPosts = pgTable(
  "channel_posts",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
    provider: text("provider").notNull(),
    status: text("status").notNull(),
    detail: text("detail").notNull().default(""),
    operationKey: text("operation_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("channel_posts_operation_unique").on(table.storeId, table.operationKey)],
);

export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    id: text("id").primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    storeId: text("store_id").references(() => stores.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().default(""),
    operation: text("operation").notNull(),
    fingerprint: text("fingerprint").notNull(),
    status: text("status").notNull(),
    response: jsonb("response"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [unique("idempotency_records_scope_unique").on(table.storeId, table.userId, table.operation, table.idempotencyKey)],
);

export const aiStockProposals = pgTable("ai_stock_proposals", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  productId: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  colorName: text("color_name").notNull().default(""),
  sizeLabel: text("size_label").notNull().default(""),
  previousQuantity: integer("previous_quantity").notNull(),
  proposedQuantity: integer("proposed_quantity").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  requestedBy: text("requested_by").references(() => staffUsers.id, { onDelete: "set null" }),
  decidedBy: text("decided_by").references(() => staffUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});

export const serviceEnquiries = pgTable(
  "service_enquiries",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
    serviceName: text("service_name").notNull().default(""),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull().default(""),
    fields: jsonb("fields").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("service_enquiries_store_idx").on(table.storeId)],
);

export const deliveryRateCards = pgTable(
  "delivery_rate_cards",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull().default("active"),
    currency: text("currency").notNull(),
    sourceFilename: text("source_filename").notNull().default(""),
    importedBy: text("imported_by"),
    effectiveFrom: text("effective_from"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("delivery_rate_cards_store_provider_version_unique").on(table.storeId, table.providerId, table.version),
    index("delivery_rate_cards_lookup_idx").on(table.storeId, table.providerId, table.status),
  ],
);

export const deliveryRateRows = pgTable(
  "delivery_rate_rows",
  {
    id: text("id").primaryKey(),
    rateCardId: text("rate_card_id")
      .notNull()
      .references(() => deliveryRateCards.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    service: text("service").notNull(),
    originZone: text("origin_zone"),
    destinationZone: text("destination_zone").notNull(),
    minWeightKg: doublePrecision("min_weight_kg"),
    maxWeightKg: doublePrecision("max_weight_kg").notNull(),
    basePriceCents: integer("base_price_cents").notNull(),
    extraPerKgCents: integer("extra_per_kg_cents"),
    fuelSurchargePct: doublePrecision("fuel_surcharge_pct"),
    remoteSurchargeCents: integer("remote_surcharge_cents"),
    vatIncluded: boolean("vat_included").notNull(),
    currency: text("currency").notNull(),
    maxLengthCm: doublePrecision("max_length_cm"),
    maxLengthGirthCm: doublePrecision("max_length_girth_cm"),
    volumetricDivisor: doublePrecision("volumetric_divisor"),
    minDays: integer("min_days"),
    maxDays: integer("max_days"),
    effectiveFrom: text("effective_from"),
    sourceUrl: text("source_url"),
  },
  (table) => [index("delivery_rate_rows_card_idx").on(table.rateCardId)],
);

export const deliveryZoneCards = pgTable(
  "delivery_zone_cards",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull().default("active"),
    sourceFilename: text("source_filename").notNull().default(""),
    importedBy: text("imported_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("delivery_zone_cards_store_provider_version_unique").on(table.storeId, table.providerId, table.version),
    index("delivery_zone_cards_lookup_idx").on(table.storeId, table.providerId, table.status),
  ],
);

export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: text("id").primaryKey(),
    zoneCardId: text("zone_card_id")
      .notNull()
      .references(() => deliveryZoneCards.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    country: text("country").notNull().default(""),
    county: text("county").notNull().default(""),
    townOrPostcodePrefix: text("town_or_postcode_prefix").notNull().default(""),
    destinationZone: text("destination_zone").notNull(),
    isRemote: boolean("is_remote").notNull().default(false),
  },
  (table) => [index("delivery_zones_card_idx").on(table.zoneCardId)],
);
