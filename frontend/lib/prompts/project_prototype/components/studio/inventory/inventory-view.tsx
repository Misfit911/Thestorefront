'use client'

import { ProvenanceLegend, StatusBadge } from '@/components/studio/badges'
import { PageHeader, SectionCard } from '@/components/studio/primitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { APPROVER_ROLES } from '@/lib/studio/catalogue'
import { formatKES } from '@/lib/studio/format'
import { summariseInventory } from '@/lib/studio/inventory'
import { createId, useStudioStore } from '@/lib/studio/store'
import type { InventoryProposal } from '@/lib/studio/types'

const LEVEL_TONE = {
  'In stock': 'text-success-foreground',
  'Low stock': 'text-warning-foreground',
  'Out of stock': 'text-destructive',
} as const

export function InventoryView() {
  const { state, update, toast } = useStudioStore()
  const summary = summariseInventory(state.stock)
  const canApprove = APPROVER_ROLES.includes(state.role)

  const resolveProposal = (proposal: InventoryProposal, approved: boolean) => {
    update((current) => ({
      ...current,
      stock: approved ? { ...current.stock, [proposal.productId]: proposal.proposed } : current.stock,
      proposals: current.proposals.map((item) =>
        item.id === proposal.id ? { ...item, status: approved ? 'Approved' : 'Rejected' } : item,
      ),
      stockHistory: approved
        ? [
            {
              id: createId(),
              text: `${proposal.productName}: ${proposal.previous} to ${proposal.proposed} (AI proposal approved)`,
              time: 'Just now',
              by: current.role,
            },
            ...current.stockHistory,
          ]
        : current.stockHistory,
    }))
    toast(approved ? 'Stock change approved' : 'Stock change rejected', approved ? 'success' : 'warning')
  }

  const pending = state.proposals.filter((proposal) => proposal.status === 'Pending')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Inventory" description="Stock levels, valuation and AI-suggested changes." />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Units on hand', value: summary.totalUnits.toLocaleString('en-KE') },
          { label: 'Value at cost', value: formatKES(summary.costValue) },
          { label: 'Value at retail', value: formatKES(summary.retailValue) },
          { label: 'Need attention', value: String(summary.lowCount + summary.outCount) },
        ].map((stat) => (
          <div key={stat.label} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <SectionCard
        title="AI stock proposals"
        description={canApprove ? `${pending.length} waiting for approval` : 'Only inventory managers and managers can approve these.'}
      >
        {state.proposals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No proposals right now.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {state.proposals.map((proposal) => (
              <li key={proposal.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{proposal.productName}</p>
                  <p className="text-sm text-muted-foreground text-pretty">{proposal.reason}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {proposal.previous} to {proposal.proposed}
                  </p>
                </div>
                {proposal.status === 'Pending' ? (
                  <div className="flex shrink-0 gap-2">
                    <Button variant="outline" size="sm" disabled={!canApprove} onClick={() => resolveProposal(proposal, false)}>
                      Reject
                    </Button>
                    <Button size="sm" disabled={!canApprove} onClick={() => resolveProposal(proposal, true)}>
                      Approve
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline">{proposal.status}</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead className="text-right">Reserved</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead>Level</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.rows.map(({ product, quantity, level }) => (
              <TableRow key={product.id}>
                <TableCell className="font-medium">{product.name}</TableCell>
                <TableCell className="text-muted-foreground">{product.sku}</TableCell>
                <TableCell className="text-right tabular-nums">{quantity}</TableCell>
                <TableCell className="text-right tabular-nums">{product.reserved}</TableCell>
                <TableCell className="text-right tabular-nums">{Math.max(quantity - product.reserved, 0)}</TableCell>
                <TableCell className={LEVEL_TONE[level]}>{level}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Stock history" description="Recent changes and who made them">
          <ol className="flex flex-col divide-y">
            {state.stockHistory.map((event) => (
              <li key={event.id} className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm text-pretty">{event.text}</p>
                <p className="text-xs text-muted-foreground">
                  {event.time} · {event.by}
                </p>
              </li>
            ))}
          </ol>
        </SectionCard>
        <SectionCard title="Stock status" description="Level labels used across the Studio">
          <ul className="flex flex-col gap-2 text-sm">
            {(Object.keys(LEVEL_TONE) as (keyof typeof LEVEL_TONE)[]).map((level) => (
              <li key={level} className="flex items-center justify-between">
                <span className={LEVEL_TONE[level]}>{level}</span>
                <StatusBadge status={level === 'Out of stock' ? 'Failed' : level === 'Low stock' ? 'Scheduled' : 'Published'} />
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <ProvenanceLegend />
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
