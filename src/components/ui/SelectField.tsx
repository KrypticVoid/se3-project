import { FieldError } from './FieldError'
import { Select } from './Select'

export function SelectField<T extends string>({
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
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; label: string }[]
  error?: string
  className?: string
  /** Lets a flow focus this control by name (the add flow's review sentence). */
  focusKey?: string
  /** Ids of text outside the field that describes it. */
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
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}
