'use client'

import { useState } from 'react'
import { ChannelMark, PageHeader, SectionCard } from '@/components/studio/primitives'
import { SocialPreviewPanel } from '@/components/studio/social/social-preview'
import { Label } from '@/components/ui/label'
import { CHANNELS, PRODUCTS } from '@/lib/studio/catalogue'
import { SAMPLE_GENERATIONS } from '@/lib/studio/samples'

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:w-80'

export function SocialChannelsView() {
  const [productId, setProductId] = useState(PRODUCTS[0].id)
  const product = PRODUCTS.find((item) => item.id === productId) ?? PRODUCTS[0]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Social Channels" description="Accounts connected to the Studio and how each post will look." />

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {CHANNELS.map((channel) => (
          <li key={channel.id} className="flex items-start gap-3 rounded-lg border bg-card p-4">
            <ChannelMark channel={channel.id} />
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {channel.label} · <span className={channel.status === 'Connected' ? 'text-success-foreground' : 'text-warning-foreground'}>{channel.status}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">{channel.account}</p>
            </div>
          </li>
        ))}
      </ul>

      <SectionCard title="Post preview" description="Captions are generated per product in the Studio.">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="social-product">Product</Label>
            <select
              id="social-product"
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
          <SocialPreviewPanel
            key={product.id}
            content={{
              productName: product.name,
              imageSrc: product.images[0].src,
              price: product.price,
              values: SAMPLE_GENERATIONS[product.category],
            }}
          />
        </div>
      </SectionCard>
    </div>
  )
}
