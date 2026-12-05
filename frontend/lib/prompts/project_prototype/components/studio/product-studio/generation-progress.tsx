'use client'

import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const STAGES = [
  'Analysing product photographs',
  'Identifying product attributes',
  'Extracting product specifications',
  'Generating product description',
  'Preparing marketing content',
  'Structuring inventory information',
]

const STAGE_DURATION_MS = 900

export function GenerationProgress({ onComplete }: { onComplete: () => void }) {
  const [completed, setCompleted] = useState(0)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    if (completed === STAGES.length) {
      const timer = window.setTimeout(() => onCompleteRef.current(), 400)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => setCompleted((count) => count + 1), STAGE_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [completed])

  const percent = Math.round((completed / STAGES.length) * 100)

  return (
    <div role="status" aria-live="polite" className="mx-auto flex max-w-lg flex-col gap-6 py-6">
      <div>
        <h2 className="text-base font-semibold">Generating product content</h2>
        <p className="text-sm text-muted-foreground">This usually takes under a minute.</p>
      </div>
      <div
        role="progressbar"
        aria-label="Generation progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${percent}%` }} />
      </div>
      <ol className="flex flex-col gap-3">
        {STAGES.map((stage, index) => {
          const done = index < completed
          const current = index === completed
          return (
            <li key={stage} className={cn('flex items-center gap-3 text-sm', !done && !current && 'text-muted-foreground')}>
              <span className="flex size-5 shrink-0 items-center justify-center">
                {done && <Check aria-hidden="true" className="size-4 text-primary" />}
                {current && (
                  <span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                )}
                {!done && !current && <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground/50" />}
              </span>
              {stage}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
