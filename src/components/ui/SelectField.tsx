import { Select } from './Select'

/** A labelled dropdown for forms, with its error line under it. */
export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  error,
  className = 'mt-3',
  focusKey,
  describedBy,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  error?: string
  /** Spacing around the field; forms stack these with a small top margin by default. */
  className?: string
  /** Lets a flow focus this control by name (see QuickAdd's review sentence). */
  focusKey?: string
  /** Ids of text outside the field that describes it (a note shown beside it), read out with the control. */
  describedBy?: string
}) {
  const description = [describedBy, error ? `${id}-error` : undefined].filter(Boolean).join(' ') || undefined
  return (
    <div className={className} data-focus-key={focusKey}>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="mt-1">
        <Select
          id={id}
          label={label}
          value={value}
          onChange={onChange}
          options={options}
          aria-invalid={error ? true : undefined}
          aria-describedby={description}
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
