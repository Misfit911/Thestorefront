import type { LucideIcon } from 'lucide-react'

export type CategoryId = 'fashion' | 'electronics' | 'furniture' | 'beauty' | 'sports' | 'general'

export type ProductStatus = 'Draft' | 'Ready' | 'Scheduled' | 'Published' | 'Failed'

export type Provenance = 'ai' | 'user' | 'missing' | 'verify'

export type ChannelId = 'website' | 'instagram' | 'facebook' | 'tiktok'

export type Role = 'Administrator' | 'Manager' | 'Product editor' | 'Inventory manager'

export type FieldValue = {
  value: string
  source: Provenance
  label?: string
}

export type FieldValues = Record<string, FieldValue>

export type SpecField = {
  key: string
  label: string
  multiline?: boolean
}

export type CategoryDefinition = {
  id: CategoryId
  label: string
  description: string
  icon: LucideIcon
  specFields: SpecField[]
}

export type ProductImage = {
  src: string
  alt: string
}

export type Product = {
  id: string
  name: string
  brand: string
  sku: string
  category: CategoryId
  subcategory: string
  status: ProductStatus
  price: number
  costPrice: number
  stock: number
  reserved: number
  lowStockAt: number
  images: ProductImage[]
  updatedAt: string
  channels: ChannelId[]
  variants?: { label: string; stock: number }[]
}

export type QueueItem = {
  id: string
  productName: string
  channel: ChannelId
  status: ProductStatus
  when: string
  note?: string
}

export type InventoryProposal = {
  id: string
  productId: string
  productName: string
  previous: number
  proposed: number
  reason: string
  status: 'Pending' | 'Approved' | 'Rejected'
}

export type StockEvent = {
  id: string
  text: string
  time: string
  by: string
}

export type StudioDraft = {
  categoryId: CategoryId
  images: ProductImage[]
  primaryIndex: number
  prompt: string
  instructions: string
  fields: FieldValues
  status: ProductStatus
}

export type Toast = {
  id: string
  message: string
  tone: 'success' | 'info' | 'warning'
}

export type StudioState = {
  role: Role
  stock: Record<string, number>
  proposals: InventoryProposal[]
  stockHistory: StockEvent[]
  queue: QueueItem[]
  toasts: Toast[]
}
