import type { Metadata } from 'next'
import { AiActivityView } from '@/components/studio/activity/ai-activity-view'

export const metadata: Metadata = {
  title: 'AI Activity · Westlands Commerce',
}

export default function AiActivityPage() {
  return <AiActivityView />
}
