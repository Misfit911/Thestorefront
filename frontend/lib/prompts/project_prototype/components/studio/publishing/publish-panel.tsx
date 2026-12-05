'use client'

import { useState } from 'react'
import { ChannelMark } from '@/components/studio/primitives'
import { SocialPreviewPanel } from '@/components/studio/social/social-preview'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CHANNELS } from '@/lib/studio/catalogue'
import { createId, useStudioStore } from '@/lib/studio/store'
import type { ChannelId, FieldValues, ProductStatus } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

type Mode = 'now' | 'schedule' | 'draft'

const MODES: { id: Mode; label: string }[] = [
  { id: 'now', label: 'Publish now' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'draft', label: 'Save as draft' },
]

const PUBLISH_DELAY_MS = 1500

export type PublishProduct = {
  name: string
  imageSrc: string
  price: number
  values: FieldValues
}

export function PublishPanel({
  product,
  onPublished,
}: {
  product: PublishProduct
  onPublished?: () => void
}) {
  const { update, toast } = useStudioStore()
  const [selected, setSelected] = useState<ChannelId[]>(['website', 'instagram'])
  const [mode, setMode] = useState<Mode>('now')
  const [scheduleAt, setScheduleAt] = useState('2026-12-05T18:00')

  const toggleChannel = (id: ChannelId, checked: boolean) =>
    setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))

  const submit = () => {
    if (selected.length === 0) {
      toast('Choose at least one destination', 'warning')
      return
    }

    const status: ProductStatus = mode === 'now' ? 'Ready' : mode === 'schedule' ? 'Scheduled' : 'Draft'
    const when =
      mode === 'now'
        ? 'Publishing now'
        : mode === 'schedule'
          ? `Scheduled for ${scheduleAt.replace('T', ' at ')}`
          : 'Not scheduled'
    const items = selected.map((channel) => ({
      id: createId(),
      productName: product.name,
      channel,
      status,
      when,
    }))

    update((current) => ({ ...current, queue: [...items, ...current.queue] }))

    if (mode !== 'now') {
      toast(mode === 'schedule' ? 'Scheduled for review' : 'Saved as draft on the queue', 'info')
      return
    }

    const ids = items.map((item) => item.id)
    window.setTimeout(() => {
      update((current) => ({
        ...current,
        queue: current.queue.map((item) =>
          ids.includes(item.id) ? { ...item, status: 'Published', when: 'Just now' } : item,
        ),
      }))
      toast(`Published to ${ids.length} ${ids.length === 1 ? 'destination' : 'destinations'}`)
      onPublished?.()
    }, PUBLISH_DELAY_MS)
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">Destinations</legend>
        {CHANNELS.map((channel) => {
          const unavailable = channel.status !== 'Connected'
          return (
            <div key={channel.id} className="flex items-start gap-3">
              <Checkbox
                id={`destination-${channel.id}`}
                checked={selected.includes(channel.id)}
                disabled={unavailable}
                aria-describedby={unavailable ? `destination-${channel.id}-note` : undefined}
                onCheckedChange={(checked) => toggleChannel(channel.id, checked)}
                className="mt-0.5"
              />
              <Label htmlFor={`destination-${channel.id}`} className="flex flex-1 items-center gap-2.5">
                <ChannelMark channel={channel.id} />
                <span className="flex flex-col">
                  <span>{channel.label}</span>
                  <span className="text-xs font-normal text-muted-foreground">{channel.account}</span>
                </span>
              </Label>
              {unavailable && (
                <span id={`destination-${channel.id}-note`} className="text-xs text-warning-foreground">
                  Reconnect in Settings to publish
                </span>
              )}
            </div>
          )
        })}
      </fieldset>

      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Publishing mode" className="grid grid-cols-3 gap-1.5">
          {MODES.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={mode === option.id}
              onClick={() => setMode(option.id)}
              className={cn(
                'rounded-md border px-2 py-2 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                mode === option.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {mode === 'schedule' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-at">Publish at</Label>
            <Input
              id="schedule-at"
              type="datetime-local"
              value={scheduleAt}
              onChange={(event) => setScheduleAt(event.target.value)}
            />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Preview</h3>
        <SocialPreviewPanel
          content={{
            productName: product.name,
            imageSrc: product.imageSrc,
            price: product.price,
            values: product.values,
          }}
        />
      </div>

      <Button onClick={submit} size="lg">
        {mode === 'now' ? 'Publish now' : mode === 'schedule' ? 'Schedule publishing' : 'Save draft'}
      </Button>
    </div>
  )
}
