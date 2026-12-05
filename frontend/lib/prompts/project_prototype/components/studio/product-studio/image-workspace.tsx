'use client'

import { ArrowLeft, ArrowRight, Camera, ImagePlus, RotateCcw, Star, Trash2, Upload } from 'lucide-react'
import Image from 'next/image'
import { IconButton } from '@/components/studio/primitives'
import { Button } from '@/components/ui/button'
import { useStudioStore } from '@/lib/studio/store'
import type { ProductImage, StudioDraft } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

type ImageWorkspaceProps = {
  images: ProductImage[]
  primaryIndex: number
  sampleImages: ProductImage[]
  onChange: (patch: Partial<StudioDraft>) => void
  compact?: boolean
}

export function ImageWorkspace({
  images,
  primaryIndex,
  sampleImages,
  onChange,
  compact = false,
}: ImageWorkspaceProps) {
  const { toast } = useStudioStore()
  const primary = images[primaryIndex]

  const movePhoto = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= images.length) return
    const next = [...images]
    ;[next[index], next[target]] = [next[target], next[index]]
    const nextPrimary =
      primaryIndex === index ? target : primaryIndex === target ? index : primaryIndex
    onChange({ images: next, primaryIndex: nextPrimary })
  }

  const removePhoto = (index: number) => {
    const next = images.filter((_, position) => position !== index)
    let nextPrimary = primaryIndex
    if (index === primaryIndex) nextPrimary = 0
    else if (primaryIndex > index) nextPrimary = primaryIndex - 1
    onChange({ images: next, primaryIndex: Math.max(0, Math.min(nextPrimary, next.length - 1)) })
    toast('Photo removed', 'info')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Product photos</h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {images.length} {images.length === 1 ? 'photo' : 'photos'}
            {images.length > 0 && ` · primary is photo ${primaryIndex + 1}`}
          </p>
        </div>
        {!compact && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => toast('Camera capture is simulated in this prototype.', 'info')}
            >
              <Camera aria-hidden="true" className="size-4" />
              Take photo
            </Button>
            <Button
              variant="outline"
              onClick={() => toast('File upload is simulated in this prototype.', 'info')}
            >
              <Upload aria-hidden="true" className="size-4" />
              Upload images
            </Button>
          </div>
        )}
      </div>

      {!compact && (
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            toast('Drag and drop upload is simulated in this prototype.', 'info')
          }}
          className="flex flex-col items-center gap-1 rounded-lg border border-dashed bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground"
        >
          <ImagePlus aria-hidden="true" className="size-5" />
          <p>Drag photos here or use Upload images</p>
          <p className="text-xs">JPG, PNG or HEIC, up to 10 photos</p>
        </div>
      )}

      {primary ? (
        <>
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg border bg-muted">
            <Image
              src={primary.src}
              alt={primary.alt}
              fill
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-contain p-4"
            />
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {images.map((image, index) => {
              const isPrimary = index === primaryIndex
              return (
                <li key={`${image.src}-${index}`} className="flex flex-col gap-2">
                  <div
                    className={cn(
                      'relative aspect-square overflow-hidden rounded-md border bg-muted',
                      isPrimary && 'ring-2 ring-primary',
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isPrimary}
                      aria-label={`Show ${image.alt}`}
                      onClick={() => onChange({ primaryIndex: index })}
                      className="absolute inset-0 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <Image src={image.src} alt="" fill sizes="160px" className="object-cover" />
                    </button>
                    {isPrimary && (
                      <span className="absolute top-1.5 left-1.5 rounded bg-primary px-1.5 py-0.5 text-[0.65rem] font-medium text-primary-foreground">
                        Primary
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <IconButton
                      label="Set as primary"
                      disabled={isPrimary}
                      onClick={() => onChange({ primaryIndex: index })}
                    >
                      <Star aria-hidden="true" className="size-4" />
                    </IconButton>
                    <IconButton label="Move earlier" disabled={index === 0} onClick={() => movePhoto(index, -1)}>
                      <ArrowLeft aria-hidden="true" className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Move later"
                      disabled={index === images.length - 1}
                      onClick={() => movePhoto(index, 1)}
                    >
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </IconButton>
                    <IconButton label="Remove photo" onClick={() => removePhoto(index)}>
                      <Trash2 aria-hidden="true" className="size-4" />
                    </IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">No photos yet. Add at least one to continue.</p>
          <Button variant="outline" onClick={() => onChange({ images: sampleImages, primaryIndex: 0 })}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Restore sample photos
          </Button>
        </div>
      )}
    </div>
  )
}
