import type { Metadata } from 'next'
import { PublishingView } from '@/components/studio/publishing/publishing-view'

export const metadata: Metadata = {
  title: 'Publishing · Westlands Commerce',
}

export default function PublishingPage() {
  return <PublishingView />
}
