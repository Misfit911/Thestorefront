import { Armchair, Dumbbell, Package, Shirt, Smartphone, Sparkles } from 'lucide-react'
import type {
  CategoryDefinition,
  CategoryId,
  Provenance,
  SpecField,
} from './types'

export const CATEGORIES: CategoryDefinition[] = [
  {
    id: 'fashion',
    label: 'Fashion & Clothing',
    description: 'Apparel and accessories with sizes and colourways.',
    icon: Shirt,
    specFields: [
      { key: 'gender', label: 'Gender' },
      { key: 'clothingType', label: 'Clothing type' },
      { key: 'sizes', label: 'Available sizes' },
      { key: 'colour', label: 'Colour' },
      { key: 'material', label: 'Material' },
      { key: 'fit', label: 'Fit' },
      { key: 'style', label: 'Style' },
      { key: 'pattern', label: 'Pattern' },
      { key: 'season', label: 'Season' },
      { key: 'careInstructions', label: 'Care instructions', multiline: true },
      { key: 'sizeGuide', label: 'Size guide', multiline: true },
      { key: 'variations', label: 'Product variations' },
    ],
  },
  {
    id: 'electronics',
    label: 'Electronics & Mobile',
    description: 'Phones, computers and devices with technical specs.',
    icon: Smartphone,
    specFields: [
      { key: 'manufacturer', label: 'Manufacturer' },
      { key: 'model', label: 'Model' },
      { key: 'storage', label: 'Storage capacity' },
      { key: 'ram', label: 'RAM' },
      { key: 'screenSize', label: 'Screen size' },
      { key: 'processor', label: 'Processor' },
      { key: 'operatingSystem', label: 'Operating system' },
      { key: 'battery', label: 'Battery capacity' },
      { key: 'colour', label: 'Colour' },
      { key: 'networkCompatibility', label: 'Network compatibility' },
      { key: 'connectivity', label: 'Connectivity' },
      { key: 'condition', label: 'Condition' },
      { key: 'warranty', label: 'Warranty' },
      { key: 'accessories', label: 'Included accessories', multiline: true },
    ],
  },
  {
    id: 'furniture',
    label: 'Furniture & Homeware',
    description: 'Furniture and home goods with dimensions and materials.',
    icon: Armchair,
    specFields: [
      { key: 'furnitureType', label: 'Furniture type' },
      { key: 'material', label: 'Material' },
      { key: 'dimensions', label: 'Dimensions' },
      { key: 'weight', label: 'Weight' },
      { key: 'colour', label: 'Colour' },
      { key: 'finish', label: 'Finish' },
      { key: 'roomType', label: 'Room type' },
      { key: 'assembly', label: 'Assembly requirements' },
      { key: 'careInstructions', label: 'Care instructions', multiline: true },
      { key: 'warranty', label: 'Warranty' },
    ],
  },
  {
    id: 'beauty',
    label: 'Beauty & Cosmetics',
    description: 'Skincare, haircare and cosmetics with ingredients.',
    icon: Sparkles,
    specFields: [
      { key: 'productType', label: 'Product type' },
      { key: 'skinHairCompatibility', label: 'Skin or hair type' },
      { key: 'ingredients', label: 'Ingredients', multiline: true },
      { key: 'volume', label: 'Volume or weight' },
      { key: 'applicationInstructions', label: 'Application instructions', multiline: true },
      { key: 'benefits', label: 'Benefits', multiline: true },
      { key: 'fragrance', label: 'Fragrance' },
      { key: 'expiry', label: 'Expiry information' },
      { key: 'manufacturer', label: 'Manufacturer' },
    ],
  },
  {
    id: 'sports',
    label: 'Sports & Outdoors',
    description: 'Equipment and apparel for training and outdoor activity.',
    icon: Dumbbell,
    specFields: [
      { key: 'equipmentType', label: 'Equipment type' },
      { key: 'material', label: 'Material' },
      { key: 'size', label: 'Size' },
      { key: 'weight', label: 'Weight' },
      { key: 'intendedActivity', label: 'Intended activity' },
      { key: 'skillLevel', label: 'Skill level' },
      { key: 'colour', label: 'Colour' },
      { key: 'technicalSpecifications', label: 'Technical specifications', multiline: true },
    ],
  },
  {
    id: 'general',
    label: 'General Merchandise',
    description: 'Flexible attributes for anything else you sell.',
    icon: Package,
    specFields: [],
  },
]

export const CATEGORY_BY_ID = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category]),
) as Record<CategoryId, CategoryDefinition>

export const DETAIL_FIELDS: SpecField[] = [
  { key: 'name', label: 'Product name' },
  { key: 'brand', label: 'Brand' },
  { key: 'sku', label: 'SKU' },
  { key: 'barcode', label: 'Barcode' },
  { key: 'subcategory', label: 'Subcategory' },
  { key: 'price', label: 'Selling price (KES)' },
  { key: 'costPrice', label: 'Cost price (KES)' },
  { key: 'quantity', label: 'Available quantity' },
  { key: 'tags', label: 'Product tags' },
]

export const DESCRIPTION_FIELDS: SpecField[] = [
  { key: 'shortDescription', label: 'Short description', multiline: true },
  { key: 'description', label: 'Full description', multiline: true },
]

export const SEO_FIELDS: SpecField[] = [
  { key: 'seoTitle', label: 'SEO title' },
  { key: 'seoDescription', label: 'SEO description', multiline: true },
  { key: 'slug', label: 'URL slug' },
]

export const SOCIAL_FIELDS: SpecField[] = [
  { key: 'instagramCaption', label: 'Instagram caption', multiline: true },
  { key: 'facebookPost', label: 'Facebook post', multiline: true },
  { key: 'tiktokCaption', label: 'TikTok caption', multiline: true },
  { key: 'hashtags', label: 'Hashtags' },
  { key: 'promoHeadline', label: 'Promotional headline' },
  { key: 'callToAction', label: 'Call to action' },
]

export const PROVENANCE_COPY: Record<Provenance, { label: string; hint: string }> = {
  ai: { label: 'AI generated', hint: 'Drafted from your description. Review before publishing.' },
  user: { label: 'You provided', hint: 'Entered by you or your team.' },
  missing: { label: 'Missing', hint: 'Not provided yet. Add it to improve listings.' },
  verify: { label: 'Verify', hint: 'AI suggested this specification. Confirm it before publishing.' },
}
