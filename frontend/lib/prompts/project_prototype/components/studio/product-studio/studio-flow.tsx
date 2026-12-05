'use client'

import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { CategoryStep } from '@/components/studio/product-studio/category-step'
import { DescribeStep } from '@/components/studio/product-studio/describe-step'
import { GenerationProgress } from '@/components/studio/product-studio/generation-progress'
import { ImageWorkspace } from '@/components/studio/product-studio/image-workspace'
import { ReviewWorkspace } from '@/components/studio/product-studio/review-workspace'
import { PageHeader } from '@/components/studio/primitives'
import { Button } from '@/components/ui/button'
import { SAMPLE_GENERATIONS, SAMPLE_IMAGES, SAMPLE_PROMPTS } from '@/lib/studio/samples'
import type { CategoryId, FieldValues, StudioDraft } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

type Step = 'category' | 'images' | 'describe' | 'generating' | 'review'

const STEPS = [
  { id: 'category', label: 'Category' },
  { id: 'images', label: 'Photos' },
  { id: 'describe', label: 'Describe' },
  { id: 'review', label: 'Review' },
] as const

function createDraft(categoryId: CategoryId): StudioDraft {
  return {
    categoryId,
    images: SAMPLE_IMAGES[categoryId],
    primaryIndex: 0,
    prompt: SAMPLE_PROMPTS[categoryId],
    instructions: '',
    fields: {},
    status: 'Draft',
  }
}

function cloneFields(source: FieldValues): FieldValues {
  return Object.fromEntries(Object.entries(source).map(([key, field]) => [key, { ...field }]))
}

export function StudioFlow() {
  const [step, setStep] = useState<Step>('category')
  const [draft, setDraft] = useState<StudioDraft>(() => createDraft('electronics'))

  const activeIndex = step === 'generating' ? 2 : STEPS.findIndex((item) => item.id === step)

  const selectCategory = (categoryId: CategoryId) =>
    setDraft((current) => (current.categoryId === categoryId ? current : createDraft(categoryId)))

  const patchDraft = (patch: Partial<StudioDraft>) =>
    setDraft((current) => ({ ...current, ...patch }))

  const updateFields = (update: (fields: FieldValues) => FieldValues) =>
    setDraft((current) => ({ ...current, fields: update(current.fields) }))

  const finishGeneration = () => {
    setDraft((current) => ({
      ...current,
      fields: cloneFields(SAMPLE_GENERATIONS[current.categoryId]),
      status: 'Draft',
    }))
    setStep('review')
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Product Studio"
        description="Turn photos and a short description into a reviewed product listing."
      />

      <ol aria-label="Progress" className="flex items-center gap-2 overflow-x-auto pb-1">
        {STEPS.map((item, index) => {
          const status = index < activeIndex ? 'done' : index === activeIndex ? 'current' : 'upcoming'
          return (
            <li
              key={item.id}
              aria-current={status === 'current' ? 'step' : undefined}
              className="flex shrink-0 items-center gap-2 text-sm"
            >
              <span
                className={cn(
                  'flex size-6 items-center justify-center rounded-full border text-xs font-medium',
                  status === 'current' && 'border-primary bg-primary text-primary-foreground',
                  status === 'done' && 'border-primary text-primary',
                  status === 'upcoming' && 'text-muted-foreground',
                )}
              >
                {index + 1}
              </span>
              <span className={cn(status === 'upcoming' ? 'text-muted-foreground' : 'font-medium')}>
                {item.label}
              </span>
              {index < STEPS.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-8 bg-border" />}
            </li>
          )
        })}
      </ol>

      <section className="rounded-lg border bg-card p-5 md:p-6">
        {step === 'category' && (
          <CategoryStep selectedId={draft.categoryId} onSelect={selectCategory} />
        )}
        {step === 'images' && (
          <ImageWorkspace
            images={draft.images}
            primaryIndex={draft.primaryIndex}
            sampleImages={SAMPLE_IMAGES[draft.categoryId]}
            onChange={patchDraft}
          />
        )}
        {step === 'describe' && (
          <DescribeStep
            categoryId={draft.categoryId}
            prompt={draft.prompt}
            instructions={draft.instructions}
            onChange={patchDraft}
          />
        )}
        {step === 'generating' && <GenerationProgress onComplete={finishGeneration} />}
        {step === 'review' && (
          <ReviewWorkspace
            draft={draft}
            onPatch={patchDraft}
            onFieldsChange={updateFields}
            onEditDescription={() => setStep('describe')}
          />
        )}
      </section>

      {(step === 'category' || step === 'images' || step === 'describe') && (
        <nav aria-label="Step navigation" className="flex items-center justify-between gap-3">
          {step === 'category' ? (
            <span />
          ) : (
            <Button
              variant="outline"
              onClick={() => setStep(step === 'images' ? 'category' : 'images')}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back
            </Button>
          )}
          {step === 'category' && (
            <Button onClick={() => setStep('images')}>
              Continue to photos
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          )}
          {step === 'images' && (
            <Button onClick={() => setStep('describe')} disabled={draft.images.length === 0}>
              Continue to description
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          )}
          {step === 'describe' && (
            <Button onClick={() => setStep('generating')} disabled={draft.prompt.trim() === ''}>
              <Sparkles aria-hidden="true" className="size-4" />
              Generate product content
            </Button>
          )}
        </nav>
      )}
    </div>
  )
}
