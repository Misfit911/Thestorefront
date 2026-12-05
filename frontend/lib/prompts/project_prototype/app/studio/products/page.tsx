import type { Metadata } from 'next'
import { ProductsView } from '@/components/studio/products/products-view'

export const metadata: Metadata = {
  title: 'Products · Westlands Commerce',
}

export default function ProductsPage() {
  return <ProductsView />
}
