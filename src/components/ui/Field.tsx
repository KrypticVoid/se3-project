import { useState, type InputHTMLAttributes, type ReactNode } from 'react'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  error?: string
  /** A quiet line under the input, like the rules for it. The error takes its place while there is one. */
  hint?: ReactNode
  /** A way forward from the error, shown just under it ("Sign in instead"). */
  action?: ReactNode
  /** A Show/Hide button for a password, so it can be checked before it's sent. */
  revealable?: boolean
}

/**
 * Labelled text input. Its hint or error is wired to it with aria-describedby,
 * so a screen reader reads the rule, or what to fix, with the field.
 */
export default function Field({ id, label, error, hint, action, revealable = false, type, className = '', ...inputProps }: FieldProps) {
  const [revealed, setRevealed] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const described = error ? errorId : hint ? hintId : null
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          name={id}
          type={revealable && revealed ? 'text' : type}
          className={`field-input ${revealable ? 'pr-[4.5rem]' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={described ?? undefined}
          {...inputProps}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((shown) => !shown)}
            aria-controls={id}
            className="absolute inset-y-1 right-1 rounded-[calc(var(--radius-control)-3px)] px-3 text-sm text-foreground-secondary hover:bg-surface hover:text-ink disabled:opacity-55"
          >
            {revealed ? 'Hide' : 'Show'}
            <span className="sr-only"> password</span>
          </button>
        )}
      </div>
      {error ? (
        <>
          <p id={errorId} className="mt-1.5 text-sm text-danger-text">
            {error}
          </p>
          {action && <div className="mt-1 text-sm">{action}</div>}
        </>
      ) : (
        hint && (
          <p id={hintId} className="mt-1.5 text-xs text-foreground-muted">
            {hint}
          </p>
        )
      )}
    </div>
  )
}
