'use client'

import { ChevronDown, RefreshCw } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

export type RegenerateScope = 'all' | 'description' | 'seo' | 'marketing'

const OPTIONS: { scope: RegenerateScope; label: string }[] = [
  { scope: 'all', label: 'Regenerate everything' },
  { scope: 'description', label: 'Regenerate description' },
  { scope: 'seo', label: 'Regenerate SEO' },
  { scope: 'marketing', label: 'Regenerate marketing content' },
]

export function RegenerateMenu({
  busy,
  onSelect,
}: {
  busy: boolean
  onSelect: (scope: RegenerateScope) => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const closeOnPointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnPointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnPointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        <RefreshCw aria-hidden="true" className={busy ? 'size-4 animate-spin' : 'size-4'} />
        {busy ? 'Regenerating…' : 'Regenerate'}
        <ChevronDown aria-hidden="true" className="size-4" />
      </Button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 z-40 mt-2 w-64 rounded-lg border bg-popover p-1 shadow-lg"
        >
          {OPTIONS.map((option) => (
            <button
              key={option.scope}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onSelect(option.scope)
              }}
              className="flex w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
