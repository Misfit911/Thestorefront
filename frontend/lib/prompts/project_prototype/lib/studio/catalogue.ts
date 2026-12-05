import { SAMPLE_IMAGES } from './samples'
import type {
  ChannelId,
  InventoryProposal,
  Product,
  QueueItem,
  Role,
  StockEvent,
} from './types'

export const BUSINESS = {
  name: 'Westlands Commerce Ltd',
  location: 'Westlands, Nairobi',
}

export const PRODUCTS: Product[] = [
  {
    id: 'prd-s24',
    name: 'Samsung Galaxy S24 Ultra 256GB',
    brand: 'Samsung',
    sku: 'SGS24U-256-TG',
    category: 'electronics',
    subcategory: 'Smartphones',
    status: 'Published',
    price: 115000,
    costPrice: 96000,
    stock: 5,
    reserved: 2,
    lowStockAt: 3,
    images: SAMPLE_IMAGES.electronics,
    updatedAt: '2 Dec, 09:12',
    channels: ['website', 'instagram', 'facebook'],
  },
  {
    id: 'prd-linen',
    name: 'Relaxed Linen Button-Up Shirt',
    brand: 'Kiln & Thread',
    sku: 'KT-LIN-SHIRT',
    category: 'fashion',
    subcategory: 'Shirts',
    status: 'Ready',
    price: 4500,
    costPrice: 2100,
    stock: 42,
    reserved: 0,
    lowStockAt: 10,
    images: SAMPLE_IMAGES.fashion,
    updatedAt: '4 Dec, 07:40',
    channels: [],
    variants: [
      { label: 'Sage', stock: 14 },
      { label: 'White', stock: 16 },
      { label: 'Navy', stock: 12 },
    ],
  },
  {
    id: 'prd-oak',
    name: 'Oak Lounge Armchair',
    brand: 'Hearth & Oak',
    sku: 'HO-LNG-OAK-GRY',
    category: 'furniture',
    subcategory: 'Armchairs',
    status: 'Published',
    price: 68000,
    costPrice: 39000,
    stock: 2,
    reserved: 1,
    lowStockAt: 3,
    images: SAMPLE_IMAGES.furniture,
    updatedAt: '1 Dec, 16:05',
    channels: ['website'],
  },
  {
    id: 'prd-serum',
    name: 'Vitamin C Brightening Serum 30ml',
    brand: 'Lumen Skin',
    sku: 'LS-VITC-30',
    category: 'beauty',
    subcategory: 'Serums',
    status: 'Scheduled',
    price: 2900,
    costPrice: 1100,
    stock: 118,
    reserved: 0,
    lowStockAt: 30,
    images: SAMPLE_IMAGES.beauty,
    updatedAt: '3 Dec, 14:20',
    channels: ['website'],
  },
  {
    id: 'prd-trail',
    name: 'Ridgeline Trail Runner 2',
    brand: 'Ridgeline',
    sku: 'RL-TR2-FG',
    category: 'sports',
    subcategory: 'Running shoes',
    status: 'Failed',
    price: 8900,
    costPrice: 5200,
    stock: 0,
    reserved: 0,
    lowStockAt: 6,
    images: SAMPLE_IMAGES.sports,
    updatedAt: '4 Dec, 08:40',
    channels: ['website'],
    variants: [
      { label: 'Size 40', stock: 0 },
      { label: 'Size 42', stock: 0 },
      { label: 'Size 44', stock: 0 },
    ],
  },
  {
    id: 'prd-pour',
    name: 'Speckled Stoneware Pour-Over Set',
    brand: 'Ember & Clay',
    sku: 'EC-POUR-SET',
    category: 'general',
    subcategory: 'Coffee brewing',
    status: 'Draft',
    price: 6500,
    costPrice: 2800,
    stock: 12,
    reserved: 0,
    lowStockAt: 5,
    images: SAMPLE_IMAGES.general,
    updatedAt: '4 Dec, 10:15',
    channels: [],
  },
]

export const CHANNELS: {
  id: ChannelId
  label: string
  mark: string
  account: string
  status: 'Connected' | 'Reconnect required'
  lastActivity: string
}[] = [
  {
    id: 'website',
    label: 'Website',
    mark: 'W',
    account: 'westlands-commerce.co.ke',
    status: 'Connected',
    lastActivity: 'Published Samsung S24 Ultra, 3 Dec, 09:12',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    mark: 'IG',
    account: '@westlandscommerce',
    status: 'Connected',
    lastActivity: 'Published Samsung S24 Ultra post, 2 Dec',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    mark: 'f',
    account: 'Westlands Commerce',
    status: 'Connected',
    lastActivity: 'Published Samsung S24 Ultra post, 2 Dec',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    mark: 'TT',
    account: '@westlandscommerce',
    status: 'Reconnect required',
    lastActivity: 'Last publish failed, 4 Dec, 08:40',
  },
]

export const QUEUE_SEED: QueueItem[] = [
  { id: 'q1', productName: 'Samsung Galaxy S24 Ultra 256GB', channel: 'website', status: 'Published', when: '3 Dec, 09:12' },
  { id: 'q2', productName: 'Samsung Galaxy S24 Ultra 256GB', channel: 'instagram', status: 'Published', when: '2 Dec, 17:30' },
  { id: 'q3', productName: 'Samsung Galaxy S24 Ultra 256GB', channel: 'facebook', status: 'Published', when: '2 Dec, 17:31' },
  { id: 'q4', productName: 'Relaxed Linen Button-Up Shirt', channel: 'website', status: 'Ready', when: 'Waiting for sign-off' },
  { id: 'q5', productName: 'Vitamin C Brightening Serum 30ml', channel: 'instagram', status: 'Scheduled', when: 'Tomorrow, 18:00' },
  {
    id: 'q6',
    productName: 'Ridgeline Trail Runner 2',
    channel: 'tiktok',
    status: 'Failed',
    when: '4 Dec, 08:40',
    note: 'TikTok needs a vertical 9:16 image or video. Add one and retry.',
  },
  { id: 'q7', productName: 'Speckled Stoneware Pour-Over Set', channel: 'website', status: 'Draft', when: 'Not scheduled' },
]

export const PROPOSALS_SEED: InventoryProposal[] = [
  {
    id: 'prp-1',
    productId: 'prd-s24',
    productName: 'Samsung Galaxy S24 Ultra 256GB',
    previous: 5,
    proposed: 3,
    reason: 'AI matched 2 Samsung S24 Ultra orders from the website to this stock count.',
    status: 'Pending',
  },
  {
    id: 'prp-2',
    productId: 'prd-serum',
    productName: 'Vitamin C Brightening Serum 30ml',
    previous: 118,
    proposed: 120,
    reason: 'Delivery note DN-2291 lists 2 extra units that are not yet in stock.',
    status: 'Pending',
  },
]

export const STOCK_HISTORY_SEED: StockEvent[] = [
  { id: 'h1', text: 'Oak Lounge Armchair: 4 to 2 after showroom sales', time: '1 Dec, 16:05', by: 'Samuel Mutua' },
  { id: 'h2', text: 'Vitamin C Serum: 120 to 118 after online orders', time: '3 Dec, 11:48', by: 'Inventory sync' },
  { id: 'h3', text: 'Linen shirt, Navy: 10 to 12 after restock', time: '2 Dec, 15:10', by: 'Samuel Mutua' },
]

export const ROLE_PERMISSIONS: {
  action: string
  roles: Record<Role, boolean>
}[] = [
  {
    action: 'View catalogue and inventory',
    roles: { Administrator: true, Manager: true, 'Product editor': true, 'Inventory manager': true },
  },
  {
    action: 'Create and edit products with AI',
    roles: { Administrator: true, Manager: true, 'Product editor': true, 'Inventory manager': false },
  },
  {
    action: 'Publish to website and social',
    roles: { Administrator: true, Manager: true, 'Product editor': true, 'Inventory manager': false },
  },
  {
    action: 'Approve AI inventory changes',
    roles: { Administrator: true, Manager: true, 'Product editor': false, 'Inventory manager': true },
  },
  {
    action: 'Adjust stock directly',
    roles: { Administrator: true, Manager: true, 'Product editor': false, 'Inventory manager': true },
  },
  {
    action: 'Manage users and roles',
    roles: { Administrator: true, Manager: false, 'Product editor': false, 'Inventory manager': false },
  },
]

export const APPROVER_ROLES: Role[] = ['Administrator', 'Manager', 'Inventory manager']
export const PUBLISHER_ROLES: Role[] = ['Administrator', 'Manager', 'Product editor']

export const TEAM_MEMBERS: { name: string; email: string; role: Role; status: 'Active' | 'Invited' }[] = [
  { name: 'Amina Otieno', email: 'amina@westlands.co.ke', role: 'Administrator', status: 'Active' },
  { name: 'David Kimani', email: 'david@westlands.co.ke', role: 'Manager', status: 'Active' },
  { name: 'Grace Wambui', email: 'grace@westlands.co.ke', role: 'Product editor', status: 'Active' },
  { name: 'Samuel Mutua', email: 'samuel@westlands.co.ke', role: 'Inventory manager', status: 'Active' },
  { name: 'Lydia Achieng', email: 'lydia@westlands.co.ke', role: 'Product editor', status: 'Invited' },
]
