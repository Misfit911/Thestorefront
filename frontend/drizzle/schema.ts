import { pgTable, foreignKey, text, integer, boolean, timestamp, unique, index, jsonb, uniqueIndex, check, bigint, primaryKey } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const heroes = pgTable("heroes", {
	id: text().primaryKey().notNull(),
	slot: text().notNull(),
	department: text(),
	eyebrow: text().notNull(),
	headline: text().notNull(),
	image: text().notNull(),
	buttonLabel: text("button_label").default('Shop').notNull(),
	storeId: text("store_id").notNull(),
	sort: integer().default(0).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "heroes_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const categories = pgTable("categories", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	department: text().notNull(),
	sort: integer().notNull(),
	storeId: text("store_id").notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "categories_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const highlights = pgTable("highlights", {
	id: text().primaryKey().notNull(),
	image: text().notNull(),
	sort: integer().notNull(),
	storeId: text("store_id").notNull(),
	productId: text("product_id"),
	categoryName: text("category_name").default('').notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "highlights_product_id_products_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "highlights_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const storeSettings = pgTable("store_settings", {
	id: text().default('default').primaryKey().notNull(),
	companyName: text("company_name").notNull(),
	logo: text().notNull(),
	announcement: text().notNull(),
	pickupAddress: text("pickup_address").notNull(),
	deliveryFeeCents: integer("delivery_fee_cents").notNull(),
	freeDeliveryThresholdCents: integer("free_delivery_threshold_cents").notNull(),
});

export const orderItems = pgTable("order_items", {
	id: text().primaryKey().notNull(),
	orderId: text("order_id").notNull(),
	productId: text("product_id"),
	name: text().notNull(),
	subtitle: text().default('').notNull(),
	size: text(),
	color: text(),
	unitPriceCents: integer("unit_price_cents").notNull(),
	quantity: integer().notNull(),
	image: text().default('').notNull(),
}, (table) => [
	foreignKey({
			columns: [table.orderId],
			foreignColumns: [orders.id],
			name: "order_items_order_id_orders_id_fk"
		}).onDelete("cascade"),
]);

export const productColors = pgTable("product_colors", {
	id: text().primaryKey().notNull(),
	productId: text("product_id").notNull(),
	name: text().notNull(),
	hex: text().notNull(),
	sort: integer().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "product_colors_product_id_products_id_fk"
		}).onDelete("cascade"),
]);

export const productImages = pgTable("product_images", {
	id: text().primaryKey().notNull(),
	productId: text("product_id").notNull(),
	colorId: text("color_id"),
	image: text().notNull(),
	alt: text().default('').notNull(),
	sort: integer().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.colorId],
			foreignColumns: [productColors.id],
			name: "product_images_color_id_product_colors_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "product_images_product_id_products_id_fk"
		}).onDelete("cascade"),
]);

export const productSizes = pgTable("product_sizes", {
	id: text().primaryKey().notNull(),
	productId: text("product_id").notNull(),
	label: text().notNull(),
	sort: integer().notNull(),
	inStock: boolean("in_stock").default(true).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "product_sizes_product_id_products_id_fk"
		}).onDelete("cascade"),
]);

export const storeApplications = pgTable("store_applications", {
	id: text().primaryKey().notNull(),
	plan: text().notNull(),
	businessName: text("business_name").notNull(),
	location: text().notNull(),
	phone: text().notNull(),
	socialUrl: text("social_url").notNull(),
	email: text().default('').notNull(),
	extraSocials: text("extra_socials").default('').notNull(),
	hoursDays: text("hours_days").default('mon,tue,wed,thu,fri,sat').notNull(),
	hoursOpen: text("hours_open").default('09:00').notNull(),
	hoursClose: text("hours_close").default('18:00').notNull(),
	registrationNumber: text("registration_number").default('').notNull(),
	identificationDetails: text("identification_details").default('').notNull(),
	taxDetails: text("tax_details").default('').notNull(),
	status: text().default('pending').notNull(),
	storeId: text("store_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
});

export const orders = pgTable("orders", {
	id: text().primaryKey().notNull(),
	orderNumber: text("order_number").notNull(),
	status: text().notNull(),
	statusDetail: text("status_detail"),
	paymentMethod: text("payment_method").notNull(),
	fullName: text("full_name").notNull(),
	email: text().notNull(),
	phone: text().notNull(),
	fulfillment: text().notNull(),
	area: text(),
	street: text(),
	note: text(),
	pickupAddress: text("pickup_address"),
	subtotalCents: integer("subtotal_cents").notNull(),
	deliveryFeeCents: integer("delivery_fee_cents").notNull(),
	totalCents: integer("total_cents").notNull(),
	stripePaymentIntentId: text("stripe_payment_intent_id"),
	mpesaCheckoutRequestId: text("mpesa_checkout_request_id"),
	mpesaMerchantRequestId: text("mpesa_merchant_request_id"),
	mpesaReceipt: text("mpesa_receipt"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	inventoryHeld: boolean("inventory_held").default(false).notNull(),
	storeId: text("store_id").notNull(),
	remindedOn: text("reminded_on"),
	deliveryProvider: text("delivery_provider"),
	pickupLocationId: text("pickup_location_id"),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "orders_store_id_stores_id_fk"
		}).onDelete("cascade"),
	unique("orders_order_number_unique").on(table.orderNumber),
]);

export const members = pgTable("members", {
	id: text().primaryKey().notNull(),
	fullName: text("full_name").notNull(),
	email: text().notNull(),
	passwordHash: text("password_hash").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	storeId: text("store_id").notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "members_store_id_stores_id_fk"
		}).onDelete("cascade"),
	unique("members_store_email_unique").on(table.email, table.storeId),
]);

export const subscribers = pgTable("subscribers", {
	id: text().primaryKey().notNull(),
	email: text().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	storeId: text("store_id").notNull(),
}, (table) => [
	unique("subscribers_store_email_unique").on(table.email, table.storeId),
]);

export const products = pgTable("products", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	subtitle: text().notNull(),
	description: text().notNull(),
	deliveryReturns: text("delivery_returns").notNull(),
	priceCents: integer("price_cents").notNull(),
	compareAtPriceCents: integer("compare_at_price_cents"),
	badge: text(),
	gender: text().notNull(),
	kids: boolean().default(false).notNull(),
	active: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	membersOnly: boolean("members_only").default(false).notNull(),
	storeId: text("store_id").default('store_nike').notNull(),
	tags: text().array().default([""]).notNull(),
	sku: text().default('').notNull(),
	barcode: text().default('').notNull(),
	weight: text().default('').notNull(),
	seoTitle: text("seo_title").default('').notNull(),
	seoDescription: text("seo_description").default('').notNull(),
	marketing: text().default('').notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	details: jsonb().default({}).notNull(),
	listingKind: text("listing_kind").default('product').notNull(),
}, (table) => [
	index("products_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "products_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const productInventory = pgTable("product_inventory", {
	id: text().primaryKey().notNull(),
	productId: text("product_id").notNull(),
	colorName: text("color_name").default('').notNull(),
	sizeLabel: text("size_label").default('').notNull(),
	quantity: integer().default(0).notNull(),
	hidden: boolean().default(false).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "product_inventory_product_id_products_id_fk"
		}).onDelete("cascade"),
	unique("product_inventory_variant_unique").on(table.colorName, table.productId, table.sizeLabel),
]);

export const footerItems = pgTable("footer_items", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	kind: text().default('text').notNull(),
	title: text().notNull(),
	body: text().default('').notNull(),
	sort: integer().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "footer_items_store_id_fkey"
		}).onDelete("cascade"),
]);

export const platformSettings = pgTable("platform_settings", {
	id: text().default('platform').primaryKey().notNull(),
	companyName: text("company_name").notNull(),
	logo: text().notNull(),
});

export const helpItems = pgTable("help_items", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	question: text().notNull(),
	answer: text().notNull(),
	sort: integer().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "help_items_store_id_fkey"
		}).onDelete("cascade"),
]);

export const stores = pgTable("stores", {
	id: text().primaryKey().notNull(),
	slug: text().notNull(),
	companyName: text("company_name").notNull(),
	logo: text().notNull(),
	description: text().default('').notNull(),
	announcement: text().notNull(),
	pickupAddress: text("pickup_address").notNull(),
	deliveryFeeCents: integer("delivery_fee_cents").notNull(),
	freeDeliveryThresholdCents: integer("free_delivery_threshold_cents").notNull(),
	subscriptionStatus: text("subscription_status").default('trial').notNull(),
	adminAccessEnabled: boolean("admin_access_enabled").default(true).notNull(),
	passwordHash: text("password_hash"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	socialUrl: text("social_url").default('').notNull(),
	phone: text().default('').notNull(),
	email: text().default('').notNull(),
	location: text().default('').notNull(),
	hoursDays: text("hours_days").default('mon,tue,wed,thu,fri,sat').notNull(),
	hoursOpen: text("hours_open").default('09:00').notNull(),
	hoursClose: text("hours_close").default('18:00').notNull(),
	plan: text().default('custom').notNull(),
	trialEndsAt: timestamp("trial_ends_at", { withTimezone: true, mode: 'string' }),
	setupPaid: boolean("setup_paid").default(false).notNull(),
	registrationNumber: text("registration_number").default('').notNull(),
	identificationDetails: text("identification_details").default('').notNull(),
	taxDetails: text("tax_details").default('').notNull(),
	pickupEnabled: boolean("pickup_enabled").default(true).notNull(),
	deliveryEnabled: boolean("delivery_enabled").default(true).notNull(),
	mtaaniAccount: text("mtaani_account").default('').notNull(),
	mpesaShortcode: text("mpesa_shortcode").default('').notNull(),
	mpesaPasskey: text("mpesa_passkey").default('').notNull(),
	mpesaConsumerKey: text("mpesa_consumer_key").default('').notNull(),
	mpesaConsumerSecret: text("mpesa_consumer_secret").default('').notNull(),
	stripePublishableKey: text("stripe_publishable_key").default('').notNull(),
	stripeSecretKey: text("stripe_secret_key").default('').notNull(),
	locationUrl: text("location_url").default('').notNull(),
	deliveryProviders: jsonb("delivery_providers").default([]).notNull(),
	pickupLocations: jsonb("pickup_locations").default([]).notNull(),
	industry: text().default('apparel').notNull(),
	country: text().default('KE').notNull(),
	currency: text().default('KES').notNull(),
	timezone: text().default('Africa/Nairobi').notNull(),
	shopPrompt: text("shop_prompt").default('').notNull(),
	trialStartedAt: timestamp("trial_started_at", { withTimezone: true, mode: 'string' }),
	trialDays: integer("trial_days").default(30).notNull(),
	referralCode: text("referral_code").default('').notNull(),
	referredBy: text("referred_by").default('').notNull(),
	referralRewardedAt: timestamp("referral_rewarded_at", { withTimezone: true, mode: 'string' }),
	deleteAfter: timestamp("delete_after", { withTimezone: true, mode: 'string' }),
	marketingOptOut: boolean("marketing_opt_out").default(false).notNull(),
	storePrompt: text("store_prompt").default('').notNull(),
	igUserCiphertext: text("ig_user_ciphertext").default('').notNull(),
	igUserIv: text("ig_user_iv").default('').notNull(),
	igUserAuthTag: text("ig_user_auth_tag").default('').notNull(),
	catalogueReady: boolean("catalogue_ready").default(true).notNull(),
	igAccessCiphertext: text("ig_access_ciphertext").default('').notNull(),
	igAccessIv: text("ig_access_iv").default('').notNull(),
	igAccessAuthTag: text("ig_access_auth_tag").default('').notNull(),
	fbPageId: text("fb_page_id").default('').notNull(),
	fbPageLink: text("fb_page_link").default('').notNull(),
	fbAccessCiphertext: text("fb_access_ciphertext").default('').notNull(),
	fbAccessIv: text("fb_access_iv").default('').notNull(),
	fbAccessAuthTag: text("fb_access_auth_tag").default('').notNull(),
}, (table) => [
	unique("stores_slug_unique").on(table.slug),
]);

export const departments = pgTable("departments", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	slug: text().notNull(),
	name: text().notNull(),
	sort: integer().notNull(),
	sourceId: text("source_id").default('').notNull(),
	sourceKind: text("source_kind").default('').notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "departments_store_id_stores_id_fk"
		}).onDelete("cascade"),
	unique("departments_store_slug_unique").on(table.slug, table.storeId),
]);

export const stockAlerts = pgTable("stock_alerts", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	productId: text("product_id").notNull(),
	colorName: text("color_name").default('').notNull(),
	sizeLabel: text("size_label").default('').notNull(),
	seenAt: timestamp("seen_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("stock_alerts_variant_unique").using("btree", table.productId.asc().nullsLast().op("text_ops"), table.colorName.asc().nullsLast().op("text_ops"), table.sizeLabel.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "stock_alerts_store_id_fkey"
		}).onDelete("cascade"),
]);

export const staffSessions = pgTable("staff_sessions", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	tokenHash: text("token_hash").notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).notNull(),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'string' }),
	userAgent: text("user_agent").default('').notNull(),
	ip: text().default('').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deviceLabel: text("device_label").default('').notNull(),
}, (table) => [
	index("staff_sessions_user_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [staffUsers.id],
			name: "staff_sessions_user_id_fkey"
		}).onDelete("cascade"),
	unique("staff_sessions_token_hash_unique").on(table.tokenHash),
]);

export const pushQueue = pgTable("push_queue", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	title: text().notNull(),
	body: text().default('').notNull(),
	url: text().notNull(),
	sentAt: timestamp("sent_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "push_queue_store_id_fkey"
		}).onDelete("cascade"),
]);

export const staffUsers = pgTable("staff_users", {
	id: text().primaryKey().notNull(),
	email: text().notNull(),
	fullName: text("full_name").notNull(),
	passwordHash: text("password_hash"),
	emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true, mode: 'string' }),
	googleSub: text("google_sub"),
	role: text().notNull(),
	storeId: text("store_id"),
	disabledAt: timestamp("disabled_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	pendingShopName: text("pending_shop_name").default('').notNull(),
	pendingIndustry: text("pending_industry").default('').notNull(),
	pendingCountry: text("pending_country").default('').notNull(),
	pendingPlan: text("pending_plan").default('').notNull(),
}, (table) => [
	uniqueIndex("staff_users_email_lower_unique").using("btree", sql`lower(email)`),
	uniqueIndex("staff_users_google_sub_unique").using("btree", table.googleSub.asc().nullsLast().op("text_ops")).where(sql`(google_sub IS NOT NULL)`),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "staff_users_store_id_fkey"
		}).onDelete("cascade"),
	check("staff_users_role_check", sql`role = ANY (ARRAY['owner'::text, 'administrator'::text, 'content_editor'::text])`),
	check("staff_users_scope_check", sql`(role = 'owner'::text) OR ((role = ANY (ARRAY['administrator'::text, 'content_editor'::text])) AND (store_id IS NOT NULL))`),
	check("staff_users_signin_check", sql`(password_hash IS NOT NULL) OR (google_sub IS NOT NULL)`),
]);

export const staffEmailVerifications = pgTable("staff_email_verifications", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	tokenHash: text("token_hash").notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).notNull(),
	usedAt: timestamp("used_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	attempts: integer().default(0).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [staffUsers.id],
			name: "staff_email_verifications_user_id_fkey"
		}).onDelete("cascade"),
	unique("staff_email_verifications_token_hash_unique").on(table.tokenHash),
]);

export const staffPasswordResets = pgTable("staff_password_resets", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	tokenHash: text("token_hash").notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).notNull(),
	usedAt: timestamp("used_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [staffUsers.id],
			name: "staff_password_resets_user_id_fkey"
		}).onDelete("cascade"),
	unique("staff_password_resets_token_hash_unique").on(table.tokenHash),
]);

export const pushSubscriptions = pgTable("push_subscriptions", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id"),
	endpoint: text().notNull(),
	p256Dh: text().notNull(),
	auth: text().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	orderId: text("order_id"),
	userId: text("user_id"),
}, (table) => [
	foreignKey({
			columns: [table.orderId],
			foreignColumns: [orders.id],
			name: "push_subscriptions_order_id_orders_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "push_subscriptions_store_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [staffUsers.id],
			name: "push_subscriptions_user_id_staff_users_id_fk"
		}).onDelete("cascade"),
	unique("push_subscriptions_endpoint_key").on(table.endpoint),
]);

export const adminAuditLogs = pgTable("admin_audit_logs", {
	id: text().primaryKey().notNull(),
	actorId: text("actor_id"),
	storeId: text("store_id"),
	action: text().notNull(),
	entityType: text("entity_type").notNull(),
	entityId: text("entity_id").default('').notNull(),
	metadata: jsonb().default({}).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("admin_audit_logs_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.actorId],
			foreignColumns: [staffUsers.id],
			name: "admin_audit_logs_actor_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "admin_audit_logs_store_id_fkey"
		}).onDelete("set null"),
]);

export const aiProviders = pgTable("ai_providers", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id"),
	kind: text().notNull(),
	label: text().notNull(),
	endpoint: text().default('').notNull(),
	model: text().notNull(),
	enabled: boolean().default(false).notNull(),
	isDefault: boolean("is_default").default(false).notNull(),
	isFallback: boolean("is_fallback").default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("ai_providers_one_default").using("btree", sql`COALESCE(store_id, 'platform'::text)`).where(sql`is_default`),
	uniqueIndex("ai_providers_one_fallback").using("btree", sql`COALESCE(store_id, 'platform'::text)`).where(sql`is_fallback`),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_providers_store_id_fkey"
		}).onDelete("cascade"),
	check("ai_providers_kind_check", sql`kind = ANY (ARRAY['gemini'::text, 'openai'::text, 'openai_compatible'::text, 'local'::text])`),
]);

export const aiProviderCredentials = pgTable("ai_provider_credentials", {
	providerId: text("provider_id").primaryKey().notNull(),
	ciphertext: text().notNull(),
	iv: text().notNull(),
	authTag: text("auth_tag").notNull(),
	keyVersion: integer("key_version").default(1).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.providerId],
			foreignColumns: [aiProviders.id],
			name: "ai_provider_credentials_provider_id_fkey"
		}).onDelete("cascade"),
]);

export const aiSystemPrompts = pgTable("ai_system_prompts", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id"),
	body: text().notNull(),
	active: boolean().default(false).notNull(),
	updatedBy: text("updated_by"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("ai_system_prompts_one_active").using("btree", sql`COALESCE(store_id, 'platform'::text)`).where(sql`active`),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_system_prompts_store_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.updatedBy],
			foreignColumns: [staffUsers.id],
			name: "ai_system_prompts_updated_by_fkey"
		}).onDelete("set null"),
]);

export const aiUploadSessions = pgTable("ai_upload_sessions", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	staffUserId: text("staff_user_id").notNull(),
	status: text().default('open').notNull(),
	sellingPriceCents: integer("selling_price_cents").notNull(),
	additionalPrompt: text("additional_prompt").default('').notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	batchId: text("batch_id"),
	sort: integer().default(0).notNull(),
	sellerInput: jsonb("seller_input").default({}).notNull(),
}, (table) => [
	index("ai_upload_sessions_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.batchId],
			foreignColumns: [aiStudioBatches.id],
			name: "ai_upload_sessions_batch_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.staffUserId],
			foreignColumns: [staffUsers.id],
			name: "ai_upload_sessions_staff_user_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_upload_sessions_store_id_fkey"
		}).onDelete("cascade"),
	check("ai_upload_sessions_price_check", sql`selling_price_cents >= 0`),
	check("ai_upload_sessions_status_check", sql`status = ANY (ARRAY['open'::text, 'ready'::text, 'generated'::text, 'saved'::text, 'expired'::text])`),
]);

export const aiStudioLimits = pgTable("ai_studio_limits", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id"),
	maxColours: integer("max_colours").default(5).notNull(),
	maxPhotosPerColour: integer("max_photos_per_colour").default(7).notNull(),
	maxPhotosPerProduct: integer("max_photos_per_product").default(35).notNull(),
	maxImageBytes: integer("max_image_bytes").default(3145728).notNull(),
	maxConcurrentUploads: integer("max_concurrent_uploads").default(5).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	maxMonthlyUploadBytes: bigint("max_monthly_upload_bytes", { mode: "number" }).default(sql`'2147483648'`).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	maxStorageBytes: bigint("max_storage_bytes", { mode: "number" }).default(sql`'10737418240'`).notNull(),
	maxGenerationsPerHour: integer("max_generations_per_hour").default(20).notNull(),
	maxRegenerationsPerHour: integer("max_regenerations_per_hour").default(3).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_studio_limits_store_id_fkey"
		}).onDelete("cascade"),
	check("ai_studio_limits_scope_check", sql`(id = 'platform'::text) OR (id ~~ 'plan:%'::text) OR (store_id IS NOT NULL)`),
]);

export const aiUploadColours = pgTable("ai_upload_colours", {
	id: text().primaryKey().notNull(),
	sessionId: text("session_id").notNull(),
	name: text().notNull(),
	hex: text().notNull(),
	sort: integer().notNull(),
}, (table) => [
	uniqueIndex("ai_upload_colours_name_unique").using("btree", sql`session_id`, sql`lower(name)`),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_upload_colours_session_id_fkey"
		}).onDelete("cascade"),
	check("ai_upload_colours_hex_check", sql`hex ~ '^#[0-9A-Fa-f]{6}$'::text`),
]);

export const aiUploadImages = pgTable("ai_upload_images", {
	id: text().primaryKey().notNull(),
	sessionId: text("session_id").notNull(),
	colourName: text("colour_name").notNull(),
	sort: integer().notNull(),
	storageKey: text("storage_key").notNull(),
	thumbKey: text("thumb_key").notNull(),
	mimeType: text("mime_type").notNull(),
	byteSize: integer("byte_size").notNull(),
	isBaseline: boolean("is_baseline").default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	modelKey: text("model_key"),
}, (table) => [
	uniqueIndex("ai_upload_images_one_baseline").using("btree", table.sessionId.asc().nullsLast().op("text_ops")).where(sql`is_baseline`),
	uniqueIndex("ai_upload_images_storage_key_unique").using("btree", table.storageKey.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_upload_images_session_id_fkey"
		}).onDelete("cascade"),
	check("ai_upload_images_mime_check", sql`mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])`),
	check("ai_upload_images_size_check", sql`byte_size > 0`),
]);

export const aiUploadSizes = pgTable("ai_upload_sizes", {
	id: text().primaryKey().notNull(),
	sessionId: text("session_id").notNull(),
	label: text().notNull(),
	sort: integer().notNull(),
}, (table) => [
	uniqueIndex("ai_upload_sizes_label_unique").using("btree", sql`session_id`, sql`lower(label)`),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_upload_sizes_session_id_fkey"
		}).onDelete("cascade"),
]);

export const aiUploadStock = pgTable("ai_upload_stock", {
	id: text().primaryKey().notNull(),
	sessionId: text("session_id").notNull(),
	colourName: text("colour_name").notNull(),
	sizeLabel: text("size_label").notNull(),
	quantity: integer().notNull(),
	hidden: boolean().default(false).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_upload_stock_session_id_fkey"
		}).onDelete("cascade"),
	unique("ai_upload_stock_variant_unique").on(table.colourName, table.sessionId, table.sizeLabel),
	check("ai_upload_stock_quantity_check", sql`quantity >= 0`),
]);

export const aiStorageLedger = pgTable("ai_storage_ledger", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	staffUserId: text("staff_user_id"),
	storageKey: text("storage_key").notNull(),
	byteSize: integer("byte_size").notNull(),
	kind: text().notNull(),
	sessionId: text("session_id"),
	productId: text("product_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	releasedAt: timestamp("released_at", { withTimezone: true, mode: 'string' }),
	ownerType: text("owner_type").default('staff').notNull(),
	deleteAfter: timestamp("delete_after", { withTimezone: true, mode: 'string' }),
	attempts: integer().default(0).notNull(),
	lastError: text("last_error").default('').notNull(),
}, (table) => [
	index("ai_storage_ledger_store_created_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "ai_storage_ledger_product_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_storage_ledger_session_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.staffUserId],
			foreignColumns: [staffUsers.id],
			name: "ai_storage_ledger_staff_user_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_storage_ledger_store_id_fkey"
		}).onDelete("cascade"),
	unique("ai_storage_ledger_key_unique").on(table.storageKey),
	check("ai_storage_ledger_kind_check", sql`kind = ANY (ARRAY['original'::text, 'catalogue'::text, 'thumbnail'::text, 'model'::text])`),
	check("ai_storage_ledger_size_check", sql`byte_size > 0`),
]);

export const aiGenerationJobs = pgTable("ai_generation_jobs", {
	id: text().primaryKey().notNull(),
	sessionId: text("session_id").notNull(),
	storeId: text("store_id").notNull(),
	staffUserId: text("staff_user_id").notNull(),
	baselineImageId: text("baseline_image_id").notNull(),
	promptId: text("prompt_id"),
	requestedProviderId: text("requested_provider_id"),
	providerId: text("provider_id"),
	model: text().default('').notNull(),
	additionalPrompt: text("additional_prompt").default('').notNull(),
	status: text().default('pending').notNull(),
	errorCategory: text("error_category").default('').notNull(),
	errorMessage: text("error_message").default('').notNull(),
	fallbackUsed: boolean("fallback_used").default(false).notNull(),
	attempt: integer().default(1).notNull(),
	idempotencyKey: text("idempotency_key").notNull(),
	startedAt: timestamp("started_at", { withTimezone: true, mode: 'string' }),
	finishedAt: timestamp("finished_at", { withTimezone: true, mode: 'string' }),
	durationMs: integer("duration_ms"),
	inputTokens: integer("input_tokens"),
	outputTokens: integer("output_tokens"),
	estimatedProviderCostCents: integer("estimated_provider_cost_cents"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("ai_generation_jobs_session_idx").using("btree", table.sessionId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	index("ai_generation_jobs_staff_created_idx").using("btree", table.staffUserId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.baselineImageId],
			foreignColumns: [aiUploadImages.id],
			name: "ai_generation_jobs_baseline_image_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.promptId],
			foreignColumns: [aiSystemPrompts.id],
			name: "ai_generation_jobs_prompt_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.providerId],
			foreignColumns: [aiProviders.id],
			name: "ai_generation_jobs_provider_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.requestedProviderId],
			foreignColumns: [aiProviders.id],
			name: "ai_generation_jobs_requested_provider_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [aiUploadSessions.id],
			name: "ai_generation_jobs_session_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.staffUserId],
			foreignColumns: [staffUsers.id],
			name: "ai_generation_jobs_staff_user_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_generation_jobs_store_id_fkey"
		}).onDelete("cascade"),
	unique("ai_generation_jobs_idempotency_unique").on(table.idempotencyKey),
	check("ai_generation_jobs_status_check", sql`status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])`),
]);

export const aiStockProposals = pgTable("ai_stock_proposals", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	productId: text("product_id").notNull(),
	colorName: text("color_name").default('').notNull(),
	sizeLabel: text("size_label").default('').notNull(),
	previousQuantity: integer("previous_quantity").notNull(),
	proposedQuantity: integer("proposed_quantity").notNull(),
	reason: text().notNull(),
	status: text().default('pending').notNull(),
	requestedBy: text("requested_by"),
	decidedBy: text("decided_by"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	decidedAt: timestamp("decided_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("ai_stock_proposals_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.decidedBy],
			foreignColumns: [staffUsers.id],
			name: "ai_stock_proposals_decided_by_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "ai_stock_proposals_product_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.requestedBy],
			foreignColumns: [staffUsers.id],
			name: "ai_stock_proposals_requested_by_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_stock_proposals_store_id_fkey"
		}).onDelete("cascade"),
	check("ai_stock_proposals_status_check", sql`status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])`),
]);

export const aiGenerationResults = pgTable("ai_generation_results", {
	jobId: text("job_id").primaryKey().notNull(),
	output: jsonb().notNull(),
	editedOutput: jsonb("edited_output"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.jobId],
			foreignColumns: [aiGenerationJobs.id],
			name: "ai_generation_results_job_id_fkey"
		}).onDelete("cascade"),
]);

export const aiProductLinks = pgTable("ai_product_links", {
	jobId: text("job_id").primaryKey().notNull(),
	productId: text("product_id").notNull(),
	savedBy: text("saved_by"),
	savedAt: timestamp("saved_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.jobId],
			foreignColumns: [aiGenerationJobs.id],
			name: "ai_product_links_job_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "ai_product_links_product_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.savedBy],
			foreignColumns: [staffUsers.id],
			name: "ai_product_links_saved_by_fkey"
		}).onDelete("set null"),
	unique("ai_product_links_product_unique").on(table.productId),
]);

export const aiStudioBatches = pgTable("ai_studio_batches", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	staffUserId: text("staff_user_id").notNull(),
	status: text().default('pending').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	finishedAt: timestamp("finished_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("ai_studio_batches_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.staffUserId],
			foreignColumns: [staffUsers.id],
			name: "ai_studio_batches_staff_user_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "ai_studio_batches_store_id_fkey"
		}).onDelete("cascade"),
]);

export const platformNotices = pgTable("platform_notices", {
	id: text().primaryKey().notNull(),
	title: text().notNull(),
	body: text().notNull(),
	severity: text().default('info').notNull(),
	target: text().default('').notNull(),
	createdBy: text("created_by"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	storeId: text("store_id"),
}, (table) => [
	index("platform_notices_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.createdBy],
			foreignColumns: [staffUsers.id],
			name: "platform_notices_created_by_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "platform_notices_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const idempotencyRecords = pgTable("idempotency_records", {
	id: text().primaryKey().notNull(),
	idempotencyKey: text("idempotency_key").notNull(),
	storeId: text("store_id"),
	userId: text("user_id").default('').notNull(),
	operation: text().notNull(),
	fingerprint: text().notNull(),
	status: text().notNull(),
	response: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).notNull(),
}, (table) => [
	uniqueIndex("idempotency_records_scope_unique").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.userId.asc().nullsLast().op("text_ops"), table.operation.asc().nullsLast().op("text_ops"), table.idempotencyKey.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "idempotency_records_store_id_fkey"
		}).onDelete("cascade"),
]);

export const channelPosts = pgTable("channel_posts", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	productId: text("product_id"),
	provider: text().notNull(),
	status: text().notNull(),
	detail: text().default('').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	operationKey: text("operation_key"),
}, (table) => [
	uniqueIndex("channel_posts_operation_unique").using("btree", table.storeId.asc().nullsLast().op("text_ops"), table.operationKey.asc().nullsLast().op("text_ops")),
	index("channel_posts_store_idx").using("btree", table.storeId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "channel_posts_product_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "channel_posts_store_id_fkey"
		}).onDelete("cascade"),
]);

export const socialAccounts = pgTable("social_accounts", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	provider: text().notNull(),
	status: text().default('disconnected').notNull(),
	accountName: text("account_name").default('').notNull(),
	externalId: text("external_id").default('').notNull(),
	ciphertext: text(),
	iv: text(),
	authTag: text("auth_tag"),
	connectedAt: timestamp("connected_at", { withTimezone: true, mode: 'string' }),
	tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "social_accounts_store_id_fkey"
		}).onDelete("cascade"),
	unique("social_accounts_store_provider_unique").on(table.provider, table.storeId),
	check("social_accounts_provider_check", sql`provider = ANY (ARRAY['instagram'::text, 'facebook'::text, 'x'::text])`),
]);

export const marketingSends = pgTable("marketing_sends", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	kind: text().notNull(),
	sentAt: timestamp("sent_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "marketing_sends_store_id_fkey"
		}).onDelete("cascade"),
	unique("marketing_sends_store_kind_unique").on(table.kind, table.storeId),
]);

export const serviceEnquiries = pgTable("service_enquiries", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	productId: text("product_id"),
	serviceName: text("service_name").default('').notNull(),
	fullName: text("full_name").notNull(),
	phone: text().notNull(),
	email: text().default('').notNull(),
	fields: jsonb().default({}).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("service_enquiries_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "service_enquiries_product_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "service_enquiries_store_id_fkey"
		}).onDelete("cascade"),
]);

export const storeConnectionRequests = pgTable("store_connection_requests", {
	id: text().primaryKey().notNull(),
	storeId: text("store_id").notNull(),
	provider: text().notNull(),
	instagramLink: text("instagram_link").default('').notNull(),
	facebookPageLink: text("facebook_page_link").default('').notNull(),
	status: text().default('pending').notNull(),
	seenAt: timestamp("seen_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("store_connection_requests_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	index("store_connection_requests_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "store_connection_requests_store_id_stores_id_fk"
		}).onDelete("cascade"),
]);

export const productDepartments = pgTable("product_departments", {
	productId: text("product_id").notNull(),
	department: text().notNull(),
	category: text().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "product_departments_product_id_products_id_fk"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.category, table.department, table.productId], name: "product_departments_product_id_department_category_pk"}),
]);

export const noticeReads = pgTable("notice_reads", {
	noticeId: text("notice_id").notNull(),
	storeId: text("store_id").notNull(),
	readAt: timestamp("read_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.noticeId],
			foreignColumns: [platformNotices.id],
			name: "notice_reads_notice_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "notice_reads_store_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.noticeId, table.storeId], name: "notice_reads_pk"}),
]);

export const storeNoticeReads = pgTable("store_notice_reads", {
	storeId: text("store_id").notNull(),
	noticeId: text("notice_id").notNull(),
	seenAt: timestamp("seen_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("store_notice_reads_store_idx").using("btree", table.storeId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.noticeId],
			foreignColumns: [platformNotices.id],
			name: "store_notice_reads_notice_id_platform_notices_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.storeId],
			foreignColumns: [stores.id],
			name: "store_notice_reads_store_id_stores_id_fk"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.noticeId, table.storeId], name: "store_notice_reads_store_id_notice_id_pk"}),
]);
