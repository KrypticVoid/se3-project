import { FieldError } from '~/components/ui/FieldError'
import { addDays, formatDay } from '~/lib/dates'
import { STEP_LABEL } from './step-classes'
import { focusHere } from './step-focus'

export function DateField({
  id,
  value,
  onChange,
  min,
  max,
  error,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  min?: string
  max: string
  error?: string
}) {
  const presets = [
    { label: 'Today', value: max },
    { label: 'Yesterday', value: addDays(max, -1) },
  ]
  const onPreset = presets.some((p) => p.value === value)
  return (
    <div>
      <label htmlFor={id} className={STEP_LABEL}>
        Date
      </label>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {presets.map((preset) => {
          const pressed = value === preset.value
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(preset.value)}
              {...focusHere(pressed)}
              data-focus-key={pressed ? 'date' : undefined}
              // Enter on the day already chosen moves the flow on; on the other, it picks that day.
              data-enter-submits={pressed ? '' : undefined}
              className="btn btn-secondary min-h-10 px-3.5 text-sm font-normal aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
            >
              {preset.label}
            </button>
          )
        })}
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          {...focusHere(!onPreset)}
          data-focus-key={onPreset ? undefined : 'date'}
          aria-label={`Date, ${formatDay(value)}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="field-input min-h-10 w-[10.5rem] py-2"
        />
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}
