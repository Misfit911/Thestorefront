import type { Metadata } from 'next'
import { StudioFlow } from '@/components/studio/product-studio/studio-flow'

export const metadata: Metadata = {
  title: 'Product Studio · Westlands Commerce',
}

export default function ProductStudioPage() {
  return <StudioFlow />
}
