import { SectionCard } from '@/components/studio/primitives'
import { cn } from '@/lib/utils'

type Point = { label: string; value: number }

type Distribution = { inStock: number; low: number; out: number }

const MAX_BAR_PX = 96

function BarChart({ data, label }: { data: Point[]; label: string }) {
  const max = Math.max(...data.map((point) => point.value), 1)
  const summary = data.map((point) => `${point.label} ${point.value}`).join(', ')

  return (
    <div role="img" aria-label={`${label}: ${summary}`}>
      <div aria-hidden="true" className="flex h-40 items-end gap-3">
        {data.map((point) => (
          <div key={point.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span className="text-xs text-muted-foreground tabular-nums">{point.value}</span>
            <div
              className="w-full max-w-10 rounded-t-sm bg-primary/80"
              style={{ height: `${Math.max((point.value / max) * MAX_BAR_PX, point.value ? 4 : 0)}px` }}
            />
            <span className="text-xs text-muted-foreground">{point.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PerformancePanels({
  created,
  publishing,
  distribution,
}: {
  created: Point[]
  publishing: Point[]
  distribution: Distribution
}) {
  const total = distribution.inStock + distribution.low + distribution.out
  const segments = [
    { label: 'In stock', value: distribution.inStock, className: 'bg-primary' },
    { label: 'Low stock', value: distribution.low, className: 'bg-warning' },
    { label: 'Out of stock', value: distribution.out, className: 'bg-destructive' },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <SectionCard title="Products created" description="New products per month">
        <BarChart data={created} label="Products created per month" />
      </SectionCard>

      <div className="grid gap-6 md:grid-cols-2">
        <SectionCard title="Publishing activity" description="Publish events per week">
          <BarChart data={publishing} label="Publish events per week" />
        </SectionCard>

        <SectionCard title="Inventory status" description={`${total} products`}>
          <div
            role="img"
            aria-label={segments.map((segment) => `${segment.label}: ${segment.value}`).join(', ')}
            className="flex h-3 overflow-hidden rounded-full bg-muted"
          >
            {segments.map(
              (segment) =>
                segment.value > 0 && (
                  <div
                    key={segment.label}
                    className={segment.className}
                    style={{ width: `${(segment.value / total) * 100}%` }}
                  />
                ),
            )}
          </div>
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            {segments.map((segment) => (
              <li key={segment.label} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn('size-2.5 rounded-full', segment.className)} />
                  {segment.label}
                </span>
                <span className="tabular-nums">{segment.value}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  )
}
