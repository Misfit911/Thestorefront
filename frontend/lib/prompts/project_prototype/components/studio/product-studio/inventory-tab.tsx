'use client'

import { ProvenanceBadge } from '@/components/studio/badges'
import { SectionCard } from '@/components/studio/primitives'
import { formatKES, parseAmount } from '@/lib/studio/format'
import type { FieldValues, SpecField } from '@/lib/studio/types'

export function InventoryTab({ values, labels }: { values: FieldValues; labels: SpecField[] }) {
  const quantity = parseAmount(values.quantity?.value ?? '')
  const price = parseAmount(values.price?.value ?? '')
  const cost = parseAmount(values.costPrice?.value ?? '')
  const margin = price > 0 && cost > 0 ? Math.round(((price - cost) / price) * 100) : null
  const attention = labels.filter((field) => {
    const source = values[field.key]?.source
    return source === 'missing' || source === 'verify'
  })

  const stats = [
    { label: 'Available units', value: quantity.toLocaleString('en-KE') },
    { label: 'Stock value at cost', value: formatKES(quantity * cost) },
    { label: 'Stock value at retail', value: formatKES(quantity * price) },
    { label: 'Gross margin', value: margin === null ? 'Add price and cost' : `${margin}%` },
  ]

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="text-base font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <SectionCard title="Needs attention" description="Details to add or confirm before this product is published.">
        {attention.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everything needed for inventory is in place.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {attention.map((field) => (
              <li key={field.key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span>{field.label}</span>
                <ProvenanceBadge source={values[field.key].source} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}
