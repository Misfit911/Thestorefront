"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { validateDetailValue } from "@/lib/commerce/draft";
import { detailFields, groupDetailFields, isConditionalFieldActive, isStrictSellerOnlyField, type DetailField, type ProductContext } from "@/lib/industries";

type ProductDetailsFieldsProps = {
  industry: string;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onBlur?: (key: string, value: string) => void;
  /** Called immediately after a select option changes so callers can persist without waiting for blur. */
  onCommit?: (key: string, value: string) => void;
  /** When true (Describe step), shows primary and matching conditional fields immediately and places remaining fields inside an expandable section. */
  compact?: boolean;
  /** Product context used to activate conditional seller fields as industry/product type changes. */
  productContext?: ProductContext;
  /** Heading text shown above the section. */
  title?: string;
  /** Optional subtitle below the heading. */
  description?: string;
  /** Optional badge or indicator renderer per field (used by ReviewFields). */
  renderBadge?: (field: DetailField, value: string) => ReactNode;
  /** Optional external error map keyed by field key. */
  errors?: Record<string, string>;
};

const CONTROL_CLASS =
  "mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3 text-sm outline-none focus:border-ink";
const TEXTAREA_CLASS =
  "mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-ink";

function DetailControl({
  field,
  industry,
  value,
  onChange,
  onBlur,
  onCommit,
  renderBadge,
  externalError,
}: {
  field: DetailField;
  industry: string;
  value: string;
  onChange: (key: string, value: string) => void;
  onBlur?: (key: string, value: string) => void;
  onCommit?: (key: string, value: string) => void;
  renderBadge?: (field: DetailField, value: string) => ReactNode;
  externalError?: string;
}) {
  const inputType = field.inputType ?? (field.multiline ? "textarea" : "text");
  const isWide = inputType === "textarea";
  const validationError = externalError ?? (value.trim() ? validateDetailValue(field.key, value, industry) : null);
  const options = field.options ?? [];
  const hasLegacyOption = Boolean(
    inputType === "select" &&
      value.trim() &&
      !options.some((option) => option.toLowerCase() === value.trim().toLowerCase()),
  );

  return (
    <label className={`block min-w-0 text-sm ${isWide ? "sm:col-span-2" : ""}`}>
      <span className="flex items-center justify-between gap-2">
        <span className="font-normal">
          {field.label}
          {field.requiredForGeneration ? (
            <span className="ml-1.5 text-xs text-muted">(required)</span>
          ) : isStrictSellerOnlyField(field) ? (
            <span className="ml-1.5 text-xs text-muted">(confirm)</span>
          ) : null}
        </span>
        {renderBadge ? renderBadge(field, value) : null}
      </span>
      {inputType === "select" ? (
        <select
          aria-invalid={Boolean(validationError)}
          className={CONTROL_CLASS}
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            onChange(field.key, next);
            if (onCommit) onCommit(field.key, next);
          }}
          onBlur={(event) => onBlur?.(field.key, event.target.value)}
        >
          <option value="">{field.placeholder || "Not specified"}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          {hasLegacyOption ? <option value={value}>{value}</option> : null}
        </select>
      ) : inputType === "textarea" ? (
        <textarea
          aria-invalid={Boolean(validationError)}
          className={TEXTAREA_CLASS}
          rows={3}
          maxLength={2000}
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
          onBlur={(event) => onBlur?.(field.key, event.target.value)}
        />
      ) : inputType === "number" ? (
        <input
          type="number"
          inputMode="numeric"
          min={field.min}
          max={field.max}
          step={field.step}
          aria-invalid={Boolean(validationError)}
          className={CONTROL_CLASS}
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
          onBlur={(event) => onBlur?.(field.key, event.target.value)}
        />
      ) : (
        <input
          type="text"
          maxLength={2000}
          aria-invalid={Boolean(validationError)}
          className={CONTROL_CLASS}
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
          onBlur={(event) => onBlur?.(field.key, event.target.value)}
        />
      )}
      {field.helperText ? (
        <span className="mt-1 block text-xs text-muted">{field.helperText}</span>
      ) : null}
      {validationError ? (
        <span className="mt-1 block text-xs text-sale" role="alert">
          {validationError}
        </span>
      ) : null}
    </label>
  );
}

function GroupedFields({
  groups,
  industry,
  values,
  onChange,
  onBlur,
  onCommit,
  renderBadge,
  errors,
}: {
  groups: { group: string; fields: DetailField[] }[];
  industry: string;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onBlur?: (key: string, value: string) => void;
  onCommit?: (key: string, value: string) => void;
  renderBadge?: (field: DetailField, value: string) => ReactNode;
  errors?: Record<string, string>;
}) {
  return (
    <div className="space-y-4">
      {groups.map(({ group, fields }) => (
        <div key={group} className="space-y-2">
          {groups.length > 1 ? (
            <p className="text-xs font-medium tracking-wide text-muted uppercase">{group}</p>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map((field) => (
              <DetailControl
                key={field.key}
                field={field}
                industry={industry}
                value={values[field.key] ?? ""}
                onChange={onChange}
                onBlur={onBlur}
                onCommit={onCommit}
                renderBadge={renderBadge}
                externalError={errors?.[field.key]}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProductDetailsFields({
  industry,
  values,
  onChange,
  onBlur,
  onCommit,
  compact = false,
  productContext,
  title = "Product details",
  description = "Only filled details are shown on your storefront.",
  renderBadge,
  errors,
}: ProductDetailsFieldsProps) {
  const fields = detailFields(industry);
  const context: ProductContext = {
    industry,
    details: values,
    ...productContext,
  };
  const isCompactVisible = (field: DetailField) => {
    if (field.primary) return true;
    if (field.generationMode === "seller_required") return true;
    if (field.requiredForGeneration && isConditionalFieldActive(field, context)) return true;
    if (
      field.generationMode === "seller_conditional" &&
      field.condition?.productTypes?.length &&
      isConditionalFieldActive(field, context)
    ) {
      return true;
    }
    return false;
  };
  const primaryFields = compact ? fields.filter(isCompactVisible) : fields;
  const extraFields = compact ? fields.filter((field) => !isCompactVisible(field)) : [];
  const filledExtraCount = extraFields.filter((field) => (values[field.key] ?? "").trim().length > 0).length;
  const hasRequiredActive = primaryFields.some((field) => field.requiredForGeneration && isConditionalFieldActive(field, context));
  const [extrasOpen, setExtrasOpen] = useState(filledExtraCount > 0);

  if (fields.length === 0) return null;

  const primaryGroups = groupDetailFields(primaryFields);
  const extraGroups = groupDetailFields(extraFields);

  return (
    <section className="space-y-3 rounded-xl border border-line/80 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          {description ? <p className="text-xs text-muted">{description}</p> : null}
        </div>
        <span className="text-xs text-muted">{hasRequiredActive ? "Required fields marked" : "Optional"}</span>
      </div>

      {primaryGroups.length > 0 ? (
        <GroupedFields
          groups={primaryGroups}
          industry={industry}
          values={values}
          onChange={onChange}
          onBlur={onBlur}
          onCommit={onCommit}
          renderBadge={renderBadge}
          errors={errors}
        />
      ) : null}

      {compact && extraGroups.length > 0 ? (
        <details
          className="group border-t border-line pt-2"
          open={extrasOpen}
          onToggle={(event) => setExtrasOpen(event.currentTarget.open)}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">
            <span>
              Additional details
              <span className="ml-1.5 text-xs font-normal text-muted">
                {filledExtraCount > 0 ? `(${filledExtraCount} filled)` : "(optional)"}
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="pt-2">
            <GroupedFields
              groups={extraGroups}
              industry={industry}
              values={values}
              onChange={onChange}
              onBlur={onBlur}
              onCommit={onCommit}
              renderBadge={renderBadge}
              errors={errors}
            />
          </div>
        </details>
      ) : null}
    </section>
  );
}
