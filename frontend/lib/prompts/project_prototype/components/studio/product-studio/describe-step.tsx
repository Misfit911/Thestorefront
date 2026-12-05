'use client'

import { Mic } from 'lucide-react'
import { IconButton } from '@/components/studio/primitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CATEGORY_BY_ID } from '@/lib/studio/categories'
import { SAMPLE_PROMPTS } from '@/lib/studio/samples'
import { useStudioStore } from '@/lib/studio/store'
import type { CategoryId, StudioDraft } from '@/lib/studio/types'

const MAX_LENGTH = 1000

export function DescribeStep({
  categoryId,
  prompt,
  instructions,
  onChange,
}: {
  categoryId: CategoryId
  prompt: string
  instructions: string
  onChange: (patch: Partial<StudioDraft>) => void
}) {
  const { toast } = useStudioStore()
  const fullExample = SAMPLE_PROMPTS[categoryId]
  const shortExample = `${fullExample.split('. ')[0]}.`

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Describe the product</h2>
          <p className="text-sm text-muted-foreground">
            Include the name, condition, size or specifications, and price. The AI drafts the rest.
          </p>
        </div>
        <Badge variant="outline">{CATEGORY_BY_ID[categoryId].label}</Badge>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="product-prompt">Tell us about your product</Label>
        <div className="relative">
          <Textarea
            id="product-prompt"
            value={prompt}
            maxLength={MAX_LENGTH}
            rows={6}
            aria-describedby="product-prompt-count"
            placeholder="e.g. Samsung Galaxy S24 Ultra, 256GB, titanium grey, excellent condition, with box and charger. KES 115,000."
            onChange={(event) => onChange({ prompt: event.target.value })}
            className="pr-12"
          />
          <div className="absolute top-2 right-2">
            <IconButton
              label="Voice input (simulated)"
              onClick={() => toast('Voice input is simulated in this prototype.', 'info')}
            >
              <Mic aria-hidden="true" className="size-4" />
            </IconButton>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onChange({ prompt: fullExample })}>
              Use full example
            </Button>
            <Button variant="outline" size="sm" onClick={() => onChange({ prompt: shortExample })}>
              Use short example
            </Button>
          </div>
          <p id="product-prompt-count" className="text-xs text-muted-foreground tabular-nums">
            {prompt.length} / {MAX_LENGTH}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="product-instructions">Additional instructions (optional)</Label>
        <Textarea
          id="product-instructions"
          value={instructions}
          rows={3}
          placeholder="e.g. Use a friendly tone and mention free delivery in Nairobi."
          onChange={(event) => onChange({ instructions: event.target.value })}
        />
      </div>
    </div>
  )
}
