import { useId } from 'react'

/** A few mutually exclusive options as one pill: a radio group styled like tabs. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  hideLabel = false,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  /** `detail` is a quieter second line, e.g. an account number. */
  options: readonly { value: T; label: string; detail?: string }[]
  /** For screen readers only, when the question above already says it. */
  hideLabel?: boolean
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className={hideLabel ? 'sr-only' : 'text-sm font-semibold text-ink'}>{label}</legend>
      <div className={`segmented flex w-full ${hideLabel ? '' : 'mt-1'}`}>
        {options.map((option) => (
          <label
            key={option.value}
            className={`segmented-option flex-1 basis-0 text-center ${option.detail ? 'py-1.5' : ''}`}
            title={option.detail ? `${option.label} ${option.detail}` : option.label}
          >
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.detail ? (
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate">{option.label}</span>
                <span className="num truncate text-xs font-normal text-foreground-muted">{option.detail}</span>
              </span>
            ) : (
              <span className="min-w-0 truncate">{option.label}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
