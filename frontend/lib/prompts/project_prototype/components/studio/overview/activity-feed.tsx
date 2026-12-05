import { SectionCard } from '@/components/studio/primitives'
import { Badge } from '@/components/ui/badge'
import type { ActivityEvent } from '@/lib/studio/overview-data'

export function ActivityFeed({ events }: { events: ActivityEvent[] }) {
  return (
    <SectionCard title="Recent activity" description="Changes across your catalogue">
      <ol className="flex flex-col">
        {events.map((event) => (
          <li key={event.id} className="flex gap-3 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
            <Badge variant="outline" className="mt-0.5 h-fit shrink-0 text-muted-foreground">
              {event.kind}
            </Badge>
            <div className="min-w-0">
              <p className="text-sm text-pretty">{event.text}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{event.time}</p>
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  )
}
