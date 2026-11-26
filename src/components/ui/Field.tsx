import type { InputHTMLAttributes } from 'react'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  error?: string
}

/** Labelled text input with an inline error wired up via aria-describedby. */
export default function Field({ id, label, error, ...inputProps }: FieldProps) {
  const errorId = `${id}-error`
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        name={id}
        className="field-input mt-1.5"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
