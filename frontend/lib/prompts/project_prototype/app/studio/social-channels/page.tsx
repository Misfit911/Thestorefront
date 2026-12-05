import type { Metadata } from 'next'
import { SocialChannelsView } from '@/components/studio/social/social-channels-view'

export const metadata: Metadata = {
  title: 'Social Channels · Westlands Commerce',
}

export default function SocialChannelsPage() {
  return <SocialChannelsView />
}
