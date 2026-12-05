'use client'

import { FieldEditor } from '@/components/studio/product-studio/field-editor'
import { SectionCard } from '@/components/studio/primitives'
import { SocialPreviewPanel, type PreviewContent } from '@/components/studio/social/social-preview'
import { SOCIAL_FIELDS } from '@/lib/studio/categories'
import type { FieldValues } from '@/lib/studio/types'

const WEBSITE_KEYS = [
  { key: 'shortDescription', label: 'Short description' },
  { key: 'description', label: 'Full description' },
  { key: 'seoTitle', label: 'Page title' },
  { key: 'seoDescription', label: 'Meta description' },
  { key: 'tags', label: 'Tags' },
]

export function MarketingPanel({
  content,
  values,
  onChange,
  onConfirm,
}: {
  content: PreviewContent
  values: FieldValues
  onChange: (key: string, value: string) => void
  onConfirm: (key: string) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title="Website content" description="Edited in the Description and SEO tabs.">
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          {WEBSITE_KEYS.map((item) => (
            <div key={item.key} className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="text-pretty">{values[item.key]?.value || 'Not provided yet'}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>

      <SectionCard title="Social copy" description="Captions and hashtags for each channel.">
        <FieldEditor fields={SOCIAL_FIELDS} values={values} onChange={onChange} onConfirm={onConfirm} />
      </SectionCard>

      <SectionCard title="Channel preview" description="How the copy looks on each channel.">
        <SocialPreviewPanel content={content} />
      </SectionCard>
    </div>
  )
}
