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
        {options.map((o) => (
          <label
            key={o.value}
            className={`segmented-option flex-1 basis-0 text-center ${o.detail ? 'py-1.5' : ''}`}
            title={o.detail ? `${o.label} ${o.detail}` : o.label}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.detail ? (
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate">{o.label}</span>
                <span className="num truncate text-xs font-normal text-foreground-muted">{o.detail}</span>
              </span>
            ) : (
              <span className="min-w-0 truncate">{o.label}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
