export type ActivityEvent = {
  id: string
  kind: 'AI' | 'Draft' | 'Inventory' | 'Published' | 'Social' | 'Regenerated'
  text: string
  time: string
}

export const ACTIVITY_EVENTS: ActivityEvent[] = [
  { id: 'a1', kind: 'AI', text: 'AI proposed a stock change for Samsung Galaxy S24 Ultra (5 to 3)', time: '20 minutes ago' },
  { id: 'a2', kind: 'AI', text: 'AI generated a product description for Samsung Galaxy S24 Ultra', time: '2 hours ago' },
  { id: 'a3', kind: 'Draft', text: 'Draft created: Speckled Stoneware Pour-Over Set', time: '3 hours ago' },
  { id: 'a4', kind: 'Inventory', text: 'Oak Lounge Armchair quantity updated to 2', time: '5 hours ago' },
  { id: 'a5', kind: 'Regenerated', text: 'SEO regenerated for Relaxed Linen Button-Up Shirt', time: 'Yesterday' },
  { id: 'a6', kind: 'Published', text: 'Samsung Galaxy S24 Ultra published to website', time: 'Yesterday' },
  { id: 'a7', kind: 'Social', text: 'Instagram and Facebook captions prepared for Vitamin C Serum', time: '2 days ago' },
]

export const PRODUCTS_CREATED_BY_MONTH = [
  { label: 'Jul', value: 0 },
  { label: 'Aug', value: 1 },
  { label: 'Sep', value: 0 },
  { label: 'Oct', value: 2 },
  { label: 'Nov', value: 1 },
  { label: 'Dec', value: 2 },
]

export const PUBLISHING_BY_WEEK = [
  { label: 'Wk 1', value: 0 },
  { label: 'Wk 2', value: 1 },
  { label: 'Wk 3', value: 0 },
  { label: 'Wk 4', value: 2 },
  { label: 'Wk 5', value: 1 },
  { label: 'Wk 6', value: 3 },
]
