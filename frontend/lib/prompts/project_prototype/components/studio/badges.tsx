import { CircleDashed, Sparkles, TriangleAlert, UserRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PROVENANCE_COPY } from '@/lib/studio/categories'
import type { Provenance, ProductStatus } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<ProductStatus, string> = {
  Published: 'border-success/30 bg-success-soft text-success',
  Ready: 'border-primary/30 bg-secondary text-foreground',
  Scheduled: 'border-border bg-secondary text-foreground',
  Draft: 'border-dashed border-border bg-background text-muted-foreground',
  Failed: 'border-destructive/30 bg-destructive/10 text-destructive',
}

export function StatusBadge({ status }: { status: ProductStatus }) {
  return (
    <Badge variant="outline" className={cn('gap-1.5 font-medium', STATUS_STYLES[status])}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {status}
    </Badge>
  )
}

const PROVENANCE_STYLES: Record<Provenance, string> = {
  ai: 'border-success/30 bg-success-soft text-success',
  user: 'border-border bg-card text-foreground',
  missing: 'border-dashed border-muted-foreground/50 bg-background text-muted-foreground',
  verify: 'border-warning bg-warning-soft text-warning-foreground',
}

const PROVENANCE_ICONS = {
  ai: Sparkles,
  user: UserRound,
  missing: CircleDashed,
  verify: TriangleAlert,
} satisfies Record<Provenance, typeof Sparkles>

export function ProvenanceBadge({ source }: { source: Provenance }) {
  const Icon = PROVENANCE_ICONS[source]
  return (
    <Badge
      variant="outline"
      title={PROVENANCE_COPY[source].hint}
      className={cn('gap-1 font-medium', PROVENANCE_STYLES[source])}
    >
      <Icon aria-hidden="true" className="size-3" />
      {PROVENANCE_COPY[source].label}
    </Badge>
  )
}

export function ProvenanceLegend() {
  const order: Provenance[] = ['ai', 'user', 'verify', 'missing']
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Field provenance key">
      {order.map((source) => (
        <ProvenanceBadge key={source} source={source} />
      ))}
    </div>
  )
}
