import { relations } from "drizzle-orm/relations";
import { stores, heroes, categories, products, highlights, orders, orderItems, productColors, productImages, productSizes, members, productInventory, footerItems, helpItems, departments, stockAlerts, staffUsers, staffSessions, pushQueue, staffEmailVerifications, staffPasswordResets, pushSubscriptions, adminAuditLogs, aiProviders, aiProviderCredentials, aiSystemPrompts, aiStudioBatches, aiUploadSessions, aiStudioLimits, aiUploadColours, aiUploadImages, aiUploadSizes, aiUploadStock, aiStorageLedger, aiGenerationJobs, aiStockProposals, aiGenerationResults, aiProductLinks, platformNotices, idempotencyRecords, channelPosts, socialAccounts, marketingSends, serviceEnquiries, storeConnectionRequests, productDepartments, noticeReads, storeNoticeReads } from "./schema";

export const heroesRelations = relations(heroes, ({one}) => ({
	store: one(stores, {
		fields: [heroes.storeId],
		references: [stores.id]
	}),
}));

export const storesRelations = relations(stores, ({many}) => ({
	heroes: many(heroes),
	categories: many(categories),
	highlights: many(highlights),
	orders: many(orders),
	members: many(members),
	products: many(products),
	footerItems: many(footerItems),
	helpItems: many(helpItems),
	departments: many(departments),
	stockAlerts: many(stockAlerts),
	pushQueues: many(pushQueue),
	staffUsers: many(staffUsers),
	pushSubscriptions: many(pushSubscriptions),
	adminAuditLogs: many(adminAuditLogs),
	aiProviders: many(aiProviders),
	aiSystemPrompts: many(aiSystemPrompts),
	aiUploadSessions: many(aiUploadSessions),
	aiStudioLimits: many(aiStudioLimits),
	aiStorageLedgers: many(aiStorageLedger),
	aiGenerationJobs: many(aiGenerationJobs),
	aiStockProposals: many(aiStockProposals),
	aiStudioBatches: many(aiStudioBatches),
	platformNotices: many(platformNotices),
	idempotencyRecords: many(idempotencyRecords),
	channelPosts: many(channelPosts),
	socialAccounts: many(socialAccounts),
	marketingSends: many(marketingSends),
	serviceEnquiries: many(serviceEnquiries),
	storeConnectionRequests: many(storeConnectionRequests),
	noticeReads: many(noticeReads),
	storeNoticeReads: many(storeNoticeReads),
}));

export const categoriesRelations = relations(categories, ({one}) => ({
	store: one(stores, {
		fields: [categories.storeId],
		references: [stores.id]
	}),
}));

export const highlightsRelations = relations(highlights, ({one}) => ({
	product: one(products, {
		fields: [highlights.productId],
		references: [products.id]
	}),
	store: one(stores, {
		fields: [highlights.storeId],
		references: [stores.id]
	}),
}));

export const productsRelations = relations(products, ({one, many}) => ({
	highlights: many(highlights),
	productColors: many(productColors),
	productImages: many(productImages),
	productSizes: many(productSizes),
	store: one(stores, {
		fields: [products.storeId],
		references: [stores.id]
	}),
	productInventories: many(productInventory),
	aiStorageLedgers: many(aiStorageLedger),
	aiStockProposals: many(aiStockProposals),
	aiProductLinks: many(aiProductLinks),
	channelPosts: many(channelPosts),
	serviceEnquiries: many(serviceEnquiries),
	productDepartments: many(productDepartments),
}));

export const orderItemsRelations = relations(orderItems, ({one}) => ({
	order: one(orders, {
		fields: [orderItems.orderId],
		references: [orders.id]
	}),
}));

export const ordersRelations = relations(orders, ({one, many}) => ({
	orderItems: many(orderItems),
	store: one(stores, {
		fields: [orders.storeId],
		references: [stores.id]
	}),
	pushSubscriptions: many(pushSubscriptions),
}));

export const productColorsRelations = relations(productColors, ({one, many}) => ({
	product: one(products, {
		fields: [productColors.productId],
		references: [products.id]
	}),
	productImages: many(productImages),
}));

export const productImagesRelations = relations(productImages, ({one}) => ({
	productColor: one(productColors, {
		fields: [productImages.colorId],
		references: [productColors.id]
	}),
	product: one(products, {
		fields: [productImages.productId],
		references: [products.id]
	}),
}));

export const productSizesRelations = relations(productSizes, ({one}) => ({
	product: one(products, {
		fields: [productSizes.productId],
		references: [products.id]
	}),
}));

export const membersRelations = relations(members, ({one}) => ({
	store: one(stores, {
		fields: [members.storeId],
		references: [stores.id]
	}),
}));

export const productInventoryRelations = relations(productInventory, ({one}) => ({
	product: one(products, {
		fields: [productInventory.productId],
		references: [products.id]
	}),
}));

export const footerItemsRelations = relations(footerItems, ({one}) => ({
	store: one(stores, {
		fields: [footerItems.storeId],
		references: [stores.id]
	}),
}));

export const helpItemsRelations = relations(helpItems, ({one}) => ({
	store: one(stores, {
		fields: [helpItems.storeId],
		references: [stores.id]
	}),
}));

export const departmentsRelations = relations(departments, ({one}) => ({
	store: one(stores, {
		fields: [departments.storeId],
		references: [stores.id]
	}),
}));

export const stockAlertsRelations = relations(stockAlerts, ({one}) => ({
	store: one(stores, {
		fields: [stockAlerts.storeId],
		references: [stores.id]
	}),
}));

export const staffSessionsRelations = relations(staffSessions, ({one}) => ({
	staffUser: one(staffUsers, {
		fields: [staffSessions.userId],
		references: [staffUsers.id]
	}),
}));

export const staffUsersRelations = relations(staffUsers, ({one, many}) => ({
	staffSessions: many(staffSessions),
	store: one(stores, {
		fields: [staffUsers.storeId],
		references: [stores.id]
	}),
	staffEmailVerifications: many(staffEmailVerifications),
	staffPasswordResets: many(staffPasswordResets),
	pushSubscriptions: many(pushSubscriptions),
	adminAuditLogs: many(adminAuditLogs),
	aiSystemPrompts: many(aiSystemPrompts),
	aiUploadSessions: many(aiUploadSessions),
	aiStorageLedgers: many(aiStorageLedger),
	aiGenerationJobs: many(aiGenerationJobs),
	aiStockProposals_decidedBy: many(aiStockProposals, {
		relationName: "aiStockProposals_decidedBy_staffUsers_id"
	}),
	aiStockProposals_requestedBy: many(aiStockProposals, {
		relationName: "aiStockProposals_requestedBy_staffUsers_id"
	}),
	aiProductLinks: many(aiProductLinks),
	aiStudioBatches: many(aiStudioBatches),
	platformNotices: many(platformNotices),
}));

export const pushQueueRelations = relations(pushQueue, ({one}) => ({
	store: one(stores, {
		fields: [pushQueue.storeId],
		references: [stores.id]
	}),
}));

export const staffEmailVerificationsRelations = relations(staffEmailVerifications, ({one}) => ({
	staffUser: one(staffUsers, {
		fields: [staffEmailVerifications.userId],
		references: [staffUsers.id]
	}),
}));

export const staffPasswordResetsRelations = relations(staffPasswordResets, ({one}) => ({
	staffUser: one(staffUsers, {
		fields: [staffPasswordResets.userId],
		references: [staffUsers.id]
	}),
}));

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({one}) => ({
	order: one(orders, {
		fields: [pushSubscriptions.orderId],
		references: [orders.id]
	}),
	store: one(stores, {
		fields: [pushSubscriptions.storeId],
		references: [stores.id]
	}),
	staffUser: one(staffUsers, {
		fields: [pushSubscriptions.userId],
		references: [staffUsers.id]
	}),
}));

export const adminAuditLogsRelations = relations(adminAuditLogs, ({one}) => ({
	staffUser: one(staffUsers, {
		fields: [adminAuditLogs.actorId],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [adminAuditLogs.storeId],
		references: [stores.id]
	}),
}));

export const aiProvidersRelations = relations(aiProviders, ({one, many}) => ({
	store: one(stores, {
		fields: [aiProviders.storeId],
		references: [stores.id]
	}),
	aiProviderCredentials: many(aiProviderCredentials),
	aiGenerationJobs_providerId: many(aiGenerationJobs, {
		relationName: "aiGenerationJobs_providerId_aiProviders_id"
	}),
	aiGenerationJobs_requestedProviderId: many(aiGenerationJobs, {
		relationName: "aiGenerationJobs_requestedProviderId_aiProviders_id"
	}),
}));

export const aiProviderCredentialsRelations = relations(aiProviderCredentials, ({one}) => ({
	aiProvider: one(aiProviders, {
		fields: [aiProviderCredentials.providerId],
		references: [aiProviders.id]
	}),
}));

export const aiSystemPromptsRelations = relations(aiSystemPrompts, ({one, many}) => ({
	store: one(stores, {
		fields: [aiSystemPrompts.storeId],
		references: [stores.id]
	}),
	staffUser: one(staffUsers, {
		fields: [aiSystemPrompts.updatedBy],
		references: [staffUsers.id]
	}),
	aiGenerationJobs: many(aiGenerationJobs),
}));

export const aiUploadSessionsRelations = relations(aiUploadSessions, ({one, many}) => ({
	aiStudioBatch: one(aiStudioBatches, {
		fields: [aiUploadSessions.batchId],
		references: [aiStudioBatches.id]
	}),
	staffUser: one(staffUsers, {
		fields: [aiUploadSessions.staffUserId],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [aiUploadSessions.storeId],
		references: [stores.id]
	}),
	aiUploadColours: many(aiUploadColours),
	aiUploadImages: many(aiUploadImages),
	aiUploadSizes: many(aiUploadSizes),
	aiUploadStocks: many(aiUploadStock),
	aiStorageLedgers: many(aiStorageLedger),
	aiGenerationJobs: many(aiGenerationJobs),
}));

export const aiStudioBatchesRelations = relations(aiStudioBatches, ({one, many}) => ({
	aiUploadSessions: many(aiUploadSessions),
	staffUser: one(staffUsers, {
		fields: [aiStudioBatches.staffUserId],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [aiStudioBatches.storeId],
		references: [stores.id]
	}),
}));

export const aiStudioLimitsRelations = relations(aiStudioLimits, ({one}) => ({
	store: one(stores, {
		fields: [aiStudioLimits.storeId],
		references: [stores.id]
	}),
}));

export const aiUploadColoursRelations = relations(aiUploadColours, ({one}) => ({
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiUploadColours.sessionId],
		references: [aiUploadSessions.id]
	}),
}));

export const aiUploadImagesRelations = relations(aiUploadImages, ({one, many}) => ({
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiUploadImages.sessionId],
		references: [aiUploadSessions.id]
	}),
	aiGenerationJobs: many(aiGenerationJobs),
}));

export const aiUploadSizesRelations = relations(aiUploadSizes, ({one}) => ({
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiUploadSizes.sessionId],
		references: [aiUploadSessions.id]
	}),
}));

export const aiUploadStockRelations = relations(aiUploadStock, ({one}) => ({
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiUploadStock.sessionId],
		references: [aiUploadSessions.id]
	}),
}));

export const aiStorageLedgerRelations = relations(aiStorageLedger, ({one}) => ({
	product: one(products, {
		fields: [aiStorageLedger.productId],
		references: [products.id]
	}),
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiStorageLedger.sessionId],
		references: [aiUploadSessions.id]
	}),
	staffUser: one(staffUsers, {
		fields: [aiStorageLedger.staffUserId],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [aiStorageLedger.storeId],
		references: [stores.id]
	}),
}));

export const aiGenerationJobsRelations = relations(aiGenerationJobs, ({one, many}) => ({
	aiUploadImage: one(aiUploadImages, {
		fields: [aiGenerationJobs.baselineImageId],
		references: [aiUploadImages.id]
	}),
	aiSystemPrompt: one(aiSystemPrompts, {
		fields: [aiGenerationJobs.promptId],
		references: [aiSystemPrompts.id]
	}),
	aiProvider_providerId: one(aiProviders, {
		fields: [aiGenerationJobs.providerId],
		references: [aiProviders.id],
		relationName: "aiGenerationJobs_providerId_aiProviders_id"
	}),
	aiProvider_requestedProviderId: one(aiProviders, {
		fields: [aiGenerationJobs.requestedProviderId],
		references: [aiProviders.id],
		relationName: "aiGenerationJobs_requestedProviderId_aiProviders_id"
	}),
	aiUploadSession: one(aiUploadSessions, {
		fields: [aiGenerationJobs.sessionId],
		references: [aiUploadSessions.id]
	}),
	staffUser: one(staffUsers, {
		fields: [aiGenerationJobs.staffUserId],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [aiGenerationJobs.storeId],
		references: [stores.id]
	}),
	aiGenerationResults: many(aiGenerationResults),
	aiProductLinks: many(aiProductLinks),
}));

export const aiStockProposalsRelations = relations(aiStockProposals, ({one}) => ({
	staffUser_decidedBy: one(staffUsers, {
		fields: [aiStockProposals.decidedBy],
		references: [staffUsers.id],
		relationName: "aiStockProposals_decidedBy_staffUsers_id"
	}),
	product: one(products, {
		fields: [aiStockProposals.productId],
		references: [products.id]
	}),
	staffUser_requestedBy: one(staffUsers, {
		fields: [aiStockProposals.requestedBy],
		references: [staffUsers.id],
		relationName: "aiStockProposals_requestedBy_staffUsers_id"
	}),
	store: one(stores, {
		fields: [aiStockProposals.storeId],
		references: [stores.id]
	}),
}));

export const aiGenerationResultsRelations = relations(aiGenerationResults, ({one}) => ({
	aiGenerationJob: one(aiGenerationJobs, {
		fields: [aiGenerationResults.jobId],
		references: [aiGenerationJobs.id]
	}),
}));

export const aiProductLinksRelations = relations(aiProductLinks, ({one}) => ({
	aiGenerationJob: one(aiGenerationJobs, {
		fields: [aiProductLinks.jobId],
		references: [aiGenerationJobs.id]
	}),
	product: one(products, {
		fields: [aiProductLinks.productId],
		references: [products.id]
	}),
	staffUser: one(staffUsers, {
		fields: [aiProductLinks.savedBy],
		references: [staffUsers.id]
	}),
}));

export const platformNoticesRelations = relations(platformNotices, ({one, many}) => ({
	staffUser: one(staffUsers, {
		fields: [platformNotices.createdBy],
		references: [staffUsers.id]
	}),
	store: one(stores, {
		fields: [platformNotices.storeId],
		references: [stores.id]
	}),
	noticeReads: many(noticeReads),
	storeNoticeReads: many(storeNoticeReads),
}));

export const idempotencyRecordsRelations = relations(idempotencyRecords, ({one}) => ({
	store: one(stores, {
		fields: [idempotencyRecords.storeId],
		references: [stores.id]
	}),
}));

export const channelPostsRelations = relations(channelPosts, ({one}) => ({
	product: one(products, {
		fields: [channelPosts.productId],
		references: [products.id]
	}),
	store: one(stores, {
		fields: [channelPosts.storeId],
		references: [stores.id]
	}),
}));

export const socialAccountsRelations = relations(socialAccounts, ({one}) => ({
	store: one(stores, {
		fields: [socialAccounts.storeId],
		references: [stores.id]
	}),
}));

export const marketingSendsRelations = relations(marketingSends, ({one}) => ({
	store: one(stores, {
		fields: [marketingSends.storeId],
		references: [stores.id]
	}),
}));

export const serviceEnquiriesRelations = relations(serviceEnquiries, ({one}) => ({
	product: one(products, {
		fields: [serviceEnquiries.productId],
		references: [products.id]
	}),
	store: one(stores, {
		fields: [serviceEnquiries.storeId],
		references: [stores.id]
	}),
}));

export const storeConnectionRequestsRelations = relations(storeConnectionRequests, ({one}) => ({
	store: one(stores, {
		fields: [storeConnectionRequests.storeId],
		references: [stores.id]
	}),
}));

export const productDepartmentsRelations = relations(productDepartments, ({one}) => ({
	product: one(products, {
		fields: [productDepartments.productId],
		references: [products.id]
	}),
}));

export const noticeReadsRelations = relations(noticeReads, ({one}) => ({
	platformNotice: one(platformNotices, {
		fields: [noticeReads.noticeId],
		references: [platformNotices.id]
	}),
	store: one(stores, {
		fields: [noticeReads.storeId],
		references: [stores.id]
	}),
}));

export const storeNoticeReadsRelations = relations(storeNoticeReads, ({one}) => ({
	platformNotice: one(platformNotices, {
		fields: [storeNoticeReads.noticeId],
		references: [platformNotices.id]
	}),
	store: one(stores, {
		fields: [storeNoticeReads.storeId],
		references: [stores.id]
	}),
}));