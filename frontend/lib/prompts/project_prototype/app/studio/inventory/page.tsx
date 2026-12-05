import type { Metadata } from 'next'
import { InventoryView } from '@/components/studio/inventory/inventory-view'

export const metadata: Metadata = {
  title: 'Inventory · Westlands Commerce',
}

export default function InventoryPage() {
  return <InventoryView />
}
