'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { ProvenanceBadge } from '@/components/studio/badges'
import { IconButton } from '@/components/studio/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { FieldValue, FieldValues, SpecField } from '@/lib/studio/types'
import { cn } from '@/lib/utils'

const EMPTY_FIELD: FieldValue = { value: '', source: 'missing' }

export function FieldEditor({
  fields,
  values,
  onChange,
  onConfirm,
}: {
  fields: SpecField[]
  values: FieldValues
  onChange: (key: string, value: string) => void
  onConfirm: (key: string) => void
}) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {fields.map((field) => (
        <FieldRow
          key={field.key}
          field={field}
          value={values[field.key] ?? EMPTY_FIELD}
          onChange={onChange}
          onConfirm={onConfirm}
        />
      ))}
    </div>
  )
}

function FieldRow({
  field,
  value,
  onChange,
  onConfirm,
}: {
  field: SpecField
  value: FieldValue
  onChange: (key: string, value: string) => void
  onConfirm: (key: string) => void
}) {
  const id = useId()
  const hintId = `${id}-hint`
  const controlClass = cn(
    value.source === 'missing' && 'border-dashed',
    value.source === 'verify' && 'border-warning bg-warning-soft/40',
  )
  const placeholder = value.source === 'missing' ? 'Not provided yet' : undefined

  return (
    <div className={cn('flex flex-col gap-1.5', field.multiline && 'md:col-span-2')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>{field.label}</Label>
        <ProvenanceBadge source={value.source} />
      </div>
      {field.multiline ? (
        <Textarea
          id={id}
          rows={3}
          value={value.value}
          placeholder={placeholder}
          aria-describedby={hintId}
          className={controlClass}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={value.value}
          placeholder={placeholder}
          aria-describedby={hintId}
          className={controlClass}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      )}
      <div id={hintId} className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        {value.source === 'verify' ? (
          <>
            <span>Confirm this value before publishing.</span>
            <Button variant="outline" size="xs" onClick={() => onConfirm(field.key)}>
              Confirm value
            </Button>
          </>
        ) : value.source === 'missing' ? (
          <span>Add this to improve your listing.</span>
        ) : null}
      </div>
    </div>
  )
}

export function CustomAttributeEditor({
  keys,
  values,
  onChange,
  onLabelChange,
  onRemove,
  onAdd,
}: {
  keys: string[]
  values: FieldValues
  onChange: (key: string, value: string) => void
  onLabelChange: (key: string, label: string) => void
  onRemove: (key: string) => void
  onAdd: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      {keys.length === 0 && (
        <p className="text-sm text-muted-foreground">No custom attributes yet. Add one for anything shoppers should know.</p>
      )}
      {keys.map((key) => {
        const field = values[key] ?? EMPTY_FIELD
        return (
          <div key={key} className="grid gap-3 rounded-lg border p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] md:items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${key}-label`}>Attribute name</Label>
              <Input
                id={`${key}-label`}
                value={field.label ?? ''}
                onChange={(event) => onLabelChange(key, event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`${key}-value`}>Value</Label>
                <ProvenanceBadge source={field.source} />
              </div>
              <Input
                id={`${key}-value`}
                value={field.value}
                onChange={(event) => onChange(key, event.target.value)}
              />
            </div>
            <IconButton label="Remove attribute" onClick={() => onRemove(key)}>
              <Trash2 aria-hidden="true" className="size-4" />
            </IconButton>
          </div>
        )
      })}
      <div>
        <Button variant="outline" onClick={onAdd}>
          <Plus aria-hidden="true" className="size-4" />
          Add attribute
        </Button>
      </div>
    </div>
  )
}
