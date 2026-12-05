'use client'

import { useState } from 'react'
import { StatusBadge } from '@/components/studio/badges'
import { ChannelMark, PageHeader, SectionCard } from '@/components/studio/primitives'
import { PublishPanel } from '@/components/studio/publishing/publish-panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CHANNELS, PRODUCTS } from '@/lib/studio/catalogue'
import { SAMPLE_GENERATIONS } from '@/lib/studio/samples'
import { useStudioStore } from '@/lib/studio/store'

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function PublishingView() {
  const { state, update, toast } = useStudioStore()
  const [productId, setProductId] = useState(PRODUCTS[0].id)
  const product = PRODUCTS.find((item) => item.id === productId) ?? PRODUCTS[0]

  const retry = (id: string) => {
    update((current) => ({
      ...current,
      queue: current.queue.map((item) =>
        item.id === id ? { ...item, status: 'Ready', when: 'Retry queued', note: undefined } : item,
      ),
    }))
    toast('Retry queued. Check the queue for the result.', 'info')
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Publishing" description="Send products to your website and social channels." />

      <section aria-label="Connected channels" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {CHANNELS.map((channel) => (
          <div key={channel.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2.5">
              <ChannelMark channel={channel.id} />
              <div className="min-w-0">
                <p className="text-sm font-medium">{channel.label}</p>
                <p className="truncate text-xs text-muted-foreground">{channel.account}</p>
              </div>
            </div>
            <Badge variant={channel.status === 'Connected' ? 'outline' : 'destructive'} className="w-fit">
              {channel.status}
            </Badge>
            <p className="text-xs text-muted-foreground text-pretty">{channel.lastActivity}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <SectionCard title="Publish a product" description="Choose a product, destinations and timing.">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="publish-product">Product</Label>
              <select
                id="publish-product"
                value={productId}
                onChange={(event) => setProductId(event.target.value)}
                className={selectClass}
              >
                {PRODUCTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <PublishPanel
              key={product.id}
              product={{
                name: product.name,
                imageSrc: product.images[0].src,
                price: product.price,
                values: SAMPLE_GENERATIONS[product.category],
              }}
            />
          </div>
        </SectionCard>

        <SectionCard title="Publishing queue" description="Latest activity across all channels">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {state.queue.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-48">
                      <p className="truncate font-medium">{item.productName}</p>
                      {item.note && <p className="text-xs text-warning-foreground text-pretty">{item.note}</p>}
                    </TableCell>
                    <TableCell>{CHANNELS.find((channel) => channel.id === item.channel)?.label}</TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{item.when}</TableCell>
                    <TableCell>
                      {item.status === 'Failed' && (
                        <Button variant="outline" size="sm" onClick={() => retry(item.id)}>
                          Retry
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
