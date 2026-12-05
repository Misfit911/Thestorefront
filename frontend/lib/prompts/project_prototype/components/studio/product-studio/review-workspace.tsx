'use client'

import { useState } from 'react'
import { Drawer } from '@/components/studio/feedback'
import { StatusBadge } from '@/components/studio/badges'
import { ImageWorkspace } from '@/components/studio/product-studio/image-workspace'
import { CustomAttributeEditor, FieldEditor } from '@/components/studio/product-studio/field-editor'
import { InventoryTab } from '@/components/studio/product-studio/inventory-tab'
import { ProductPreview } from '@/components/studio/product-studio/product-preview'
import { RegenerateMenu, type RegenerateScope } from '@/components/studio/product-studio/regenerate-menu'
import { MarketingPanel } from '@/components/studio/product-studio/marketing-panel'
import { ProvenanceLegend } from '@/components/studio/badges'
import { PublishPanel } from '@/components/studio/publishing/publish-panel'
import { PreviewImage } from '@/components/studio/social/social-preview'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  CATEGORY_BY_ID,
  DESCRIPTION_FIELDS,
  DETAIL_FIELDS,
  SEO_FIELDS,
  SOCIAL_FIELDS,
} from '@/lib/studio/categories'
import { parseAmount } from '@/lib/studio/format'
import { SAMPLE_IMAGES } from '@/lib/studio/samples'
import { useStudioStore } from '@/lib/studio/store'
import type { FieldValues, SpecField, StudioDraft } from '@/lib/studio/types'

type TabId = 'details' | 'specifications' | 'description' | 'seo' | 'marketing' | 'inventory'

const TAB_LABELS: Record<TabId, string> = {
  details: 'Details',
  specifications: 'Specifications',
  description: 'Description',
  seo: 'SEO',
  marketing: 'Marketing',
  inventory: 'Inventory',
}

const REGENERATE_LABELS: Record<RegenerateScope, string> = {
  all: 'Product content',
  description: 'Description',
  seo: 'SEO',
  marketing: 'Marketing content',
}

type ReviewWorkspaceProps = {
  draft: StudioDraft
  onPatch: (patch: Partial<StudioDraft>) => void
  onFieldsChange: (update: (fields: FieldValues) => FieldValues) => void
  onEditDescription: () => void
}

export function ReviewWorkspace({ draft, onPatch, onFieldsChange, onEditDescription }: ReviewWorkspaceProps) {
  const { toast } = useStudioStore()
  const [tab, setTab] = useState<TabId>('details')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [regenerating, setRegenerating] = useState(false)

  const category = CATEGORY_BY_ID[draft.categoryId]
  const values = draft.fields
  const name = values.name?.value ?? ''
  const primaryImage = draft.images[draft.primaryIndex]
  const price = parseAmount(values.price?.value ?? '')

  const tabFields: Record<Exclude<TabId, 'inventory' | 'specifications'>, SpecField[]> = {
    details: DETAIL_FIELDS,
    description: DESCRIPTION_FIELDS,
    seo: SEO_FIELDS,
    marketing: SOCIAL_FIELDS,
  }

  const changeField = (key: string, value: string) =>
    onFieldsChange((fields) => ({
      ...fields,
      [key]: { ...fields[key], value, source: value.trim() ? 'user' : 'missing' },
    }))

  const confirmField = (key: string) =>
    onFieldsChange((fields) => {
      const current = fields[key]
      return current ? { ...fields, [key]: { ...current, source: 'user' } } : fields
    })

  const changeLabel = (key: string, label: string) =>
    onFieldsChange((fields) => ({ ...fields, [key]: { ...fields[key], label } }))

  const removeField = (key: string) =>
    onFieldsChange((fields) => Object.fromEntries(Object.entries(fields).filter(([field]) => field !== key)))

  const addCustomField = () =>
    onFieldsChange((fields) => ({
      ...fields,
      [`custom-${Date.now()}`]: { value: '', source: 'missing', label: 'New attribute' },
    }))

  const regenerate = (scope: RegenerateScope) => {
    setRegenerating(true)
    window.setTimeout(() => {
      setRegenerating(false)
      toast(`${REGENERATE_LABELS[scope]} refreshed. Review the copy before publishing.`, 'info')
    }, 1200)
  }

  const customKeys = Object.keys(values).filter((key) => key.startsWith('custom'))
  const reviewLabels: SpecField[] = [
    ...DETAIL_FIELDS,
    ...DESCRIPTION_FIELDS,
    ...SEO_FIELDS,
    ...SOCIAL_FIELDS,
    ...category.specFields,
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold text-balance">{name || 'Untitled product'}</h2>
          <StatusBadge status={draft.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => toast('Draft saved. Nothing was published.', 'success')}
          >
            Save draft
          </Button>
          <RegenerateMenu busy={regenerating} onSelect={regenerate} />
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            Preview
          </Button>
          <Button onClick={() => setPublishOpen(true)}>Publish</Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <ImageWorkspace
            compact
            images={draft.images}
            primaryIndex={draft.primaryIndex}
            sampleImages={SAMPLE_IMAGES[draft.categoryId]}
            onChange={onPatch}
          />
          <ProvenanceLegend />

          <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)}>
            <TabsList className="w-full justify-start overflow-x-auto">
              {(Object.keys(TAB_LABELS) as TabId[]).map((id) => (
                <TabsTrigger key={id} value={id}>
                  {TAB_LABELS[id]}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="details" className="pt-5">
              <FieldEditor fields={DETAIL_FIELDS} values={values} onChange={changeField} onConfirm={confirmField} />
            </TabsContent>

            <TabsContent value="specifications" className="pt-5">
              {category.specFields.length > 0 && (
                <div className="mb-6">
                  <FieldEditor
                    fields={category.specFields}
                    values={values}
                    onChange={changeField}
                    onConfirm={confirmField}
                  />
                </div>
              )}
              <CustomAttributeEditor
                keys={customKeys}
                values={values}
                onChange={changeField}
                onLabelChange={changeLabel}
                onRemove={removeField}
                onAdd={addCustomField}
              />
            </TabsContent>

            <TabsContent value="description" className="flex flex-col gap-5 pt-5">
              <FieldEditor
                fields={DESCRIPTION_FIELDS}
                values={values}
                onChange={changeField}
                onConfirm={confirmField}
              />
              <div>
                <Button variant="outline" size="sm" onClick={onEditDescription}>
                  Edit product photos or prompt
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="seo" className="flex flex-col gap-5 pt-5">
              <FieldEditor fields={SEO_FIELDS} values={values} onChange={changeField} onConfirm={confirmField} />
              <div className="rounded-lg border bg-background p-4">
                <p className="text-xs text-muted-foreground">Search result preview</p>
                <p className="mt-1 text-base text-primary">{values.seoTitle?.value || name || 'SEO title'}</p>
                <p className="text-xs text-muted-foreground">
                  westlands-commerce.co.ke/products/{values.slug?.value || 'product-slug'}
                </p>
                <p className="mt-1 text-sm text-pretty text-muted-foreground">
                  {values.seoDescription?.value || 'Meta description appears here.'}
                </p>
              </div>
            </TabsContent>

            <TabsContent value="marketing" className="pt-5">
              <MarketingPanel
                content={{ productName: name || 'Untitled product', imageSrc: primaryImage?.src ?? '', price, values }}
                values={values}
                onChange={changeField}
                onConfirm={confirmField}
              />
            </TabsContent>

            <TabsContent value="inventory" className="pt-5">
              <InventoryTab values={values} labels={reviewLabels} />
            </TabsContent>
          </Tabs>
        </div>

        <aside className="xl:sticky xl:top-20 xl:self-start">
          <ProductPreview draft={draft} />
        </aside>
      </div>

      <Drawer
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        title="Storefront preview"
        description="How this product looks on your website."
      >
        <ProductPreview draft={draft} />
      </Drawer>

      <Drawer
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title="Publish product"
        description="Choose where this product goes and when."
      >
        <PublishPanel
          product={{
            name: name || 'Untitled product',
            imageSrc: primaryImage?.src ?? '',
            price,
            values,
          }}
          onPublished={() => onPatch({ status: 'Published' })}
        />
      </Drawer>
    </div>
  )
}
