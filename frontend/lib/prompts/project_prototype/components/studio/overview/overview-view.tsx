'use client'

import Link from 'next/link'
import { ActivityFeed } from '@/components/studio/overview/activity-feed'
import { PerformancePanels } from '@/components/studio/overview/performance-charts'
import { PageHeader } from '@/components/studio/primitives'
import { buttonVariants } from '@/components/ui/button'
import { PRODUCTS } from '@/lib/studio/catalogue'
import { formatKES } from '@/lib/studio/format'
import { summariseInventory } from '@/lib/studio/inventory'
import {
  ACTIVITY_EVENTS,
  PRODUCTS_CREATED_BY_MONTH,
  PUBLISHING_BY_WEEK,
} from '@/lib/studio/overview-data'
import { useStudioStore } from '@/lib/studio/store'

const QUICK_ACTIONS = [
  { href: '/studio/product-studio', label: 'Create product', variant: 'default' as const },
  { href: '/studio/product-studio', label: 'Generate product content', variant: 'outline' as const },
  { href: '/studio/inventory', label: 'Manage inventory', variant: 'outline' as const },
  { href: '/studio/publishing', label: 'View publishing queue', variant: 'outline' as const },
]

export function OverviewView() {
  const { state } = useStudioStore()
  const inventory = summariseInventory(state.stock)
  const categoryCount = new Set(PRODUCTS.map((product) => product.category)).size

  const metrics = [
    { label: 'Total products', value: String(PRODUCTS.length), hint: `Across ${categoryCount} categories` },
    {
      label: 'Active',
      value: String(PRODUCTS.filter((product) => product.status === 'Published').length),
      hint: 'Published status',
    },
    {
      label: 'Drafts',
      value: String(PRODUCTS.filter((product) => product.status === 'Draft').length),
      hint: 'Waiting for review',
    },
    {
      label: 'Low stock',
      value: String(inventory.lowCount + inventory.outCount),
      hint: `${inventory.outCount} out of stock`,
    },
    { label: 'Inventory value', value: formatKES(inventory.costValue), hint: 'At cost price' },
    {
      label: 'Published this month',
      value: String(PRODUCTS.filter((product) => product.channels.length > 0).length),
      hint: 'On at least one channel',
    },
  ]

  const distribution = {
    inStock: inventory.rows.filter((row) => row.level === 'In stock').length,
    low: inventory.lowCount,
    out: inventory.outCount,
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description="Catalogue, stock and publishing for Westlands Commerce."
      />

      <section aria-label="Quick actions" className="flex flex-wrap gap-2">
        {QUICK_ACTIONS.map((action) => (
          <Link
            key={action.label}
            href={action.href}
            className={buttonVariants({ variant: action.variant })}
          >
            {action.label}
          </Link>
        ))}
      </section>

      <section aria-label="Summary metrics" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {metrics.map((metric) => (
          <div key={metric.label} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">{metric.label}</p>
            <p className="text-xl font-semibold tracking-tight tabular-nums">{metric.value}</p>
            <p className="text-xs text-muted-foreground">{metric.hint}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PerformancePanels
          created={PRODUCTS_CREATED_BY_MONTH}
          publishing={PUBLISHING_BY_WEEK}
          distribution={distribution}
        />
        <ActivityFeed events={ACTIVITY_EVENTS} />
      </div>
    </div>
  )
}
