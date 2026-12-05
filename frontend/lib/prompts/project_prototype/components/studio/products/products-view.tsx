'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { StatusBadge } from '@/components/studio/badges'
import { Drawer } from '@/components/studio/feedback'
import { ChannelMark, PageHeader } from '@/components/studio/primitives'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CATEGORIES } from '@/lib/studio/categories'
import { CHANNELS, PRODUCTS } from '@/lib/studio/catalogue'
import { formatKES } from '@/lib/studio/format'
import { getStockLevel } from '@/lib/studio/inventory'
import { useStudioStore } from '@/lib/studio/store'
import type { CategoryId } from '@/lib/studio/types'

const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function ProductsView() {
  const { state } = useStudioStore()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | CategoryId>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const needle = query.trim().toLowerCase()
  const visible = PRODUCTS.filter(
    (product) =>
      (category === 'all' || product.category === category) &&
      `${product.name} ${product.brand} ${product.sku}`.toLowerCase().includes(needle),
  )
  const selected = PRODUCTS.find((product) => product.id === openId) ?? null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Products" description="Everything in your catalogue, including drafts." />

      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="product-search">Search</Label>
            <Input
              id="product-search"
              type="search"
              placeholder="Name, brand or SKU"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="md:w-72"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="product-category">Category</Label>
            <select
              id="product-category"
              value={category}
              onChange={(event) => setCategory(event.target.value as 'all' | CategoryId)}
              className={selectClass}
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Link href="/studio/product-studio" className={buttonVariants()}>
          New product
        </Link>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Channels</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((product) => {
              const quantity = state.stock[product.id] ?? product.stock
              const level = getStockLevel(quantity, product.lowStockAt)
              return (
                <TableRow key={product.id}>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setOpenId(product.id)}
                      className="text-left font-medium hover:underline focus-visible:outline-none focus-visible:underline"
                    >
                      {product.name}
                    </button>
                    <p className="text-xs text-muted-foreground">{product.sku}</p>
                  </TableCell>
                  <TableCell>{CATEGORIES.find((item) => item.id === product.category)?.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatKES(product.price)}</TableCell>
                  <TableCell>
                    <span className="tabular-nums">{quantity}</span>{' '}
                    <span className="text-xs text-muted-foreground">· {level}</span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={product.status} />
                  </TableCell>
                  <TableCell>
                    {product.channels.length === 0 ? (
                      <span className="text-sm text-muted-foreground">None</span>
                    ) : (
                      <div className="flex gap-1">
                        {product.channels.map((channel) => (
                          <ChannelMark key={channel} channel={channel} />
                        ))}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
        {visible.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">No products match these filters.</p>
        )}
      </div>

      <Drawer
        open={selected !== null}
        onOpenChange={(open) => !open && setOpenId(null)}
        title={selected?.name ?? 'Product'}
        description={selected ? `${selected.brand} · ${selected.sku}` : undefined}
      >
        {selected && (
          <div className="flex flex-col gap-5">
            <div className="relative aspect-square overflow-hidden rounded-md border bg-muted">
              <Image
                src={selected.images[0].src}
                alt={selected.images[0].alt}
                fill
                sizes="400px"
                className="object-contain p-6"
              />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt className="text-muted-foreground">Price</dt>
              <dd className="text-right tabular-nums">{formatKES(selected.price)}</dd>
              <dt className="text-muted-foreground">Cost</dt>
              <dd className="text-right tabular-nums">{formatKES(selected.costPrice)}</dd>
              <dt className="text-muted-foreground">On hand</dt>
              <dd className="text-right tabular-nums">{state.stock[selected.id] ?? selected.stock}</dd>
              <dt className="text-muted-foreground">Reserved</dt>
              <dd className="text-right tabular-nums">{selected.reserved}</dd>
              <dt className="text-muted-foreground">Updated</dt>
              <dd className="text-right">{selected.updatedAt}</dd>
            </dl>
            {selected.variants && (
              <ul className="flex flex-col divide-y rounded-md border text-sm">
                {selected.variants.map((variant) => (
                  <li key={variant.label} className="flex justify-between px-3 py-2">
                    <span>{variant.label}</span>
                    <span className="tabular-nums">{variant.stock}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted-foreground">
              Channels:{' '}
              {selected.channels.length === 0
                ? 'not published yet'
                : selected.channels.map((id) => CHANNELS.find((item) => item.id === id)?.label).join(', ')}
            </p>
            <Button render={<Link href="/studio/product-studio" />}>Open in Product Studio</Button>
          </div>
        )}
      </Drawer>
    </div>
  )
}
