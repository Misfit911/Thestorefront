'use client'

import { Copy, ImageOff } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'
import { ChannelMark, IconButton, SectionCard } from '@/components/studio/primitives'
import { CHANNELS } from '@/lib/studio/catalogue'
import { formatKES } from '@/lib/studio/format'
import { createId, useStudioStore } from '@/lib/studio/store'
import type { ChannelId, FieldValues } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

export type PreviewContent = {
  productName: string
  imageSrc: string
  price: number
  values: FieldValues
}

const DEFAULT_CHANNELS: ChannelId[] = ['website', 'instagram', 'facebook', 'tiktok']

export function PreviewImage({ src, alt, sizes, className }: { src: string; alt: string; sizes: string; className?: string }) {
  if (!src) {
    return (
      <div className={cn('flex items-center justify-center bg-muted text-muted-foreground', className)}>
        <ImageOff aria-hidden="true" className="size-6" />
        <span className="sr-only">No photo selected</span>
      </div>
    )
  }
  return <Image src={src} alt={alt} fill sizes={sizes} className={cn('object-contain p-6', className)} />
}

export function SocialPreviewPanel({
  content,
  channels = DEFAULT_CHANNELS,
}: {
  content: PreviewContent
  channels?: ChannelId[]
}) {
  const [channel, setChannel] = useState<ChannelId>(channels[0] ?? 'website')

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Preview channel" className="flex flex-wrap gap-1.5">
        {channels.map((id) => {
          const label = CHANNELS.find((item) => item.id === id)?.label ?? id
          const selected = id === channel
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => setChannel(id)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                selected ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>
      <PreviewCard channel={channel} content={content} />
    </div>
  )
}

function PreviewCard({ channel, content }: { channel: ChannelId; content: PreviewContent }) {
  const { toast } = useStudioStore()
  const text = (key: string) => content.values[key]?.value ?? ''

  const copy = (value: string, label: string) => {
    navigator.clipboard
      ?.writeText(value)
      .then(() => toast(`${label} copied`, 'info'))
      .catch(() => toast('Copying is not available in this browser', 'warning'))
  }

  if (channel === 'instagram') {
    return (
      <article aria-label="Instagram post preview" className="mx-auto w-full max-w-sm overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-2.5 p-3">
          <ChannelMark channel="instagram" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">westlandscommerce</p>
            <p className="text-xs text-muted-foreground">Westlands, Nairobi</p>
          </div>
        </div>
        <div className="relative aspect-square bg-muted">
          <PreviewImage src={content.imageSrc} alt={content.productName} sizes="384px" />
        </div>
        <div className="flex flex-col gap-2 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm text-pretty">
              <span className="font-semibold">westlandscommerce </span>
              {text('instagramCaption')}
            </p>
            <IconButton label="Copy caption" onClick={() => copy(text('instagramCaption'), 'Caption')}>
              <Copy aria-hidden="true" className="size-4" />
            </IconButton>
          </div>
          <p className="text-sm text-primary">{text('hashtags')}</p>
        </div>
      </article>
    )
  }

  if (channel === 'facebook') {
    return (
      <article aria-label="Facebook post preview" className="mx-auto w-full max-w-md overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-2.5 p-3">
          <ChannelMark channel="facebook" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Westlands Commerce</p>
            <p className="text-xs text-muted-foreground">Just now</p>
          </div>
          <IconButton label="Copy post" onClick={() => copy(text('facebookPost'), 'Post')}>
            <Copy aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
        <p className="px-3 pb-3 text-sm text-pretty">{text('facebookPost')}</p>
        <div className="relative aspect-[4/3] bg-muted">
          <PreviewImage src={content.imageSrc} alt={content.productName} sizes="448px" />
        </div>
        <div className="flex items-center justify-between gap-3 border-t p-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">westlands-commerce.co.ke</p>
            <p className="truncate text-sm font-semibold">{content.productName}</p>
          </div>
          <span className="shrink-0 rounded-md bg-secondary px-3 py-1.5 text-sm font-medium">{text('callToAction')}</span>
        </div>
      </article>
    )
  }

  if (channel === 'tiktok') {
    return (
      <article aria-label="TikTok video preview" className="mx-auto w-full max-w-[240px] overflow-hidden rounded-2xl bg-foreground text-background">
        <div className="relative aspect-[9/16] bg-foreground">
          <PreviewImage src={content.imageSrc} alt={content.productName} sizes="240px" className="p-10" />
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-foreground/85 p-3">
            <p className="text-sm text-pretty">{text('tiktokCaption')}</p>
            <p className="text-xs opacity-80">{text('hashtags')}</p>
          </div>
        </div>
      </article>
    )
  }

  return (
    <article aria-label="Website product page preview" className="mx-auto w-full max-w-md overflow-hidden rounded-lg border bg-card">
      <div className="relative aspect-[4/3] bg-muted">
        <PreviewImage src={content.imageSrc} alt={content.productName} sizes="448px" />
      </div>
      <div className="flex flex-col gap-2 p-4">
        <p className="truncate text-xs text-muted-foreground">westlands-commerce.co.ke/products/{text('slug')}</p>
        <h3 className="font-semibold text-balance">{text('seoTitle') || content.productName}</h3>
        <p className="text-sm text-pretty text-muted-foreground">{text('shortDescription')}</p>
        <p className="text-base font-semibold tabular-nums">{formatKES(content.price)}</p>
        <span className="mt-1 inline-flex w-fit rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
          Add to cart
        </span>
      </div>
    </article>
  )
}

export { SectionCard, createId }
