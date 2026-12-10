import { useId } from 'react'
import { FieldError } from '~/components/ui/FieldError'
import * as messages from '~/paraglide/messages.js'

/** A question answered with one tap: Yes or No, neither chosen until they pick. */
export function YesNo({
  name,
  label,
  hint,
  value,
  onChange,
  error,
}: {
  name: string
  label: string
  hint?: string
  value: 'yes' | 'no' | ''
  onChange: (answer: 'yes' | 'no') => void
  error?: string
}) {
  const id = useId()
  const described = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  return (
    <fieldset aria-describedby={described} aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium text-ink">{label}</legend>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-xs text-foreground-muted">
          {hint}
        </p>
      )}
      <div className="segmented mt-2 flex w-full max-w-56">
        {(['yes', 'no'] as const).map((answer) => (
          <label key={answer} className="segmented-option flex-1 basis-0 text-center">
            <input type="radio" name={name} value={answer} checked={value === answer} onChange={() => onChange(answer)} />
            <span>{answer === 'yes' ? messages.identity_yes() : messages.identity_no()}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  )
}
