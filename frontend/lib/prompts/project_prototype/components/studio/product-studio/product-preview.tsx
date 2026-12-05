'use client'

import { StatusBadge } from '@/components/studio/badges'
import { PreviewImage } from '@/components/studio/social/social-preview'
import { formatKES, parseAmount } from '@/lib/studio/format'
import type { StudioDraft } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

function splitList(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function ProductPreview({ draft, className }: { draft: StudioDraft; className?: string }) {
  const { fields, images, primaryIndex, status } = draft
  const value = (key: string) => fields[key]?.value ?? ''
  const primary = images[primaryIndex]
  const options = [...splitList(value('sizes')), ...splitList(value('colour'))]
  const verifyCount = Object.values(fields).filter((field) => field.source === 'verify').length
  const missingCount = Object.values(fields).filter((field) => field.source === 'missing').length

  return (
    <article
      aria-label="Live product preview"
      className={cn('flex flex-col gap-4 rounded-lg border bg-card p-4', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Live preview</p>
        <StatusBadge status={status} />
      </div>
      <div className="relative aspect-square overflow-hidden rounded-md border bg-muted">
        <PreviewImage
          src={primary?.src ?? ''}
          alt={value('name') || 'Product photo'}
          sizes="360px"
          className="p-6"
        />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">{value('brand') || 'Brand'}</p>
        <h3 className="text-base font-semibold text-balance">{value('name') || 'Untitled product'}</h3>
        <p className="text-lg font-semibold tabular-nums">{formatKES(parseAmount(value('price')))}</p>
      </div>
      <p className="text-sm text-pretty text-muted-foreground">
        {value('shortDescription') || 'Short description appears here.'}
      </p>
      {options.length > 0 && (
        <ul aria-label="Available options" className="flex flex-wrap gap-1.5">
          {options.map((option) => (
            <li key={option} className="rounded-md border px-2 py-1 text-xs">
              {option}
            </li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-2 gap-2 border-t pt-4 text-sm">
        <dt className="text-muted-foreground">Available</dt>
        <dd className="text-right tabular-nums">{value('quantity') || '0'}</dd>
        <dt className="text-muted-foreground">SKU</dt>
        <dd className="text-right">{value('sku') || 'Not set'}</dd>
      </dl>
      {(verifyCount > 0 || missingCount > 0) && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-xs text-warning-foreground">
          {verifyCount} specification{verifyCount === 1 ? '' : 's'} to confirm · {missingCount} detail
          {missingCount === 1 ? '' : 's'} missing
        </p>
      )}
    </article>
  )
}
