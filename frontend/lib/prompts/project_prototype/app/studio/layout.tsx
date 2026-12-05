import type { ReactNode } from 'react'
import { AppShell } from '@/components/studio/app-shell'
import { Toaster } from '@/components/studio/feedback'
import { TooltipProvider } from '@/components/ui/tooltip'

export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <AppShell>{children}</AppShell>
      <Toaster />
    </TooltipProvider>
  )
}
