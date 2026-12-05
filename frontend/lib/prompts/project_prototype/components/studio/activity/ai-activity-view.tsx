'use client'

import Link from 'next/link'
import { PageHeader, SectionCard } from '@/components/studio/primitives'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { ACTIVITY_EVENTS } from '@/lib/studio/overview-data'
import { useStudioStore } from '@/lib/studio/store'

export function AiActivityView() {
  const { state, update, toast } = useStudioStore()
  const aiEvents = ACTIVITY_EVENTS.filter((event) => event.kind === 'AI' || event.kind === 'Regenerated')
  const failedItems = state.queue.filter((item) => item.status === 'Failed')
  const pendingCount = state.proposals.filter((proposal) => proposal.status === 'Pending').length

  const retry = (id: string) => {
    update((current) => ({
      ...current,
      queue: current.queue.map((item) =>
        item.id === id ? { ...item, status: 'Ready', when: 'Retry queued', note: undefined } : item,
      ),
    }))
    toast('Retry queued', 'info')
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="AI Activity" description="What the assistant generated, proposed and where it needs help." />

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard title="Generated content" description="Descriptions, SEO and captions">
          <ol className="flex flex-col divide-y">
            {aiEvents.map((event) => (
              <li key={event.id} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm text-pretty">{event.text}</p>
                <p className="text-xs text-muted-foreground">{event.time}</p>
              </li>
            ))}
          </ol>
        </SectionCard>

        <SectionCard title="Inventory proposals" description={`${pendingCount} waiting for approval`}>
          <p className="text-sm text-muted-foreground text-pretty">
            The assistant suggests stock changes from orders and delivery notes. Nothing changes until someone approves it.
          </p>
          <Link href="/studio/inventory" className={buttonVariants({ variant: 'outline', className: 'mt-4' })}>
            Review proposals
          </Link>
        </SectionCard>

        <SectionCard title="Failed publishes" description="Items that need a fix before they can go live">
          {failedItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing failed.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {failedItems.map((item) => (
                <li key={item.id} className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="destructive">Failed</Badge>
                    <span className="text-sm font-medium">{item.productName}</span>
                  </div>
                  {item.note && <p className="text-xs text-muted-foreground text-pretty">{item.note}</p>}
                  <Button variant="outline" size="sm" className="w-fit" onClick={() => retry(item.id)}>
                    Retry
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
