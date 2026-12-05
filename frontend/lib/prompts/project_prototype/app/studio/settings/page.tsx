import type { Metadata } from 'next'
import { SettingsView } from '@/components/studio/settings/settings-view'

export const metadata: Metadata = {
  title: 'Settings · Westlands Commerce',
}

export default function SettingsPage() {
  return <SettingsView />
}
