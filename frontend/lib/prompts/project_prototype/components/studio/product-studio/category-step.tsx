'use client'

import { Check } from 'lucide-react'
import { CATEGORIES } from '@/lib/studio/categories'
import type { CategoryId } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

export function CategoryStep({
  selectedId,
  onSelect,
}: {
  selectedId: CategoryId
  onSelect: (id: CategoryId) => void
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold">What are you selling?</h2>
        <p className="text-sm text-muted-foreground">
          The category decides which specification fields appear in the review.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CATEGORIES.map((category) => {
          const selected = category.id === selectedId
          const Icon = category.icon
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(category.id)}
              className={cn(
                'flex items-start gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                selected ? 'border-primary bg-secondary' : 'bg-card hover:bg-accent',
              )}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background">
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 text-sm font-medium">
                  {category.label}
                  {selected && <Check aria-hidden="true" className="size-4 text-primary" />}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{category.description}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
