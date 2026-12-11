import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'
import * as messages from '~/paraglide/messages.js'
import { FieldError } from './FieldError'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: ReactNode
  /** Replaces the default label classes, to match the form's other labels. */
  labelClassName?: string
  error?: string
  /** A quiet line under the input; the error takes its place while there is one. */
  hint?: ReactNode
  /** A way forward shown under the error ("Sign in instead"). */
  action?: ReactNode
  /** A Show/Hide button, so a password can be checked before it's sent. */
  revealable?: boolean
}

/** A labelled text input, with its hint or error wired to it through aria-describedby. */
export function Field({
  id,
  label,
  labelClassName = 'text-sm font-medium text-ink',
  error,
  hint,
  action,
  revealable = false,
  type,
  className = '',
  ...inputProps
}: FieldProps) {
  const [revealed, setRevealed] = useState(false)
  // Passwords only: a password typed in capitals is the commonest "wrong password".
  const [capsLock, setCapsLock] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const capsId = `${id}-caps`
  const password = type === 'password'
  const described = [error ? errorId : hint ? hintId : null, password && capsLock ? capsId : null].filter(Boolean).join(' ') || null
  const readCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
    if (password) setCapsLock(event.getModifierState('CapsLock'))
  }
  return (
    <div className={className}>
      <label htmlFor={id} className={`block ${labelClassName}`}>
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
          onKeyDown={(event) => {
            readCapsLock(event)
            inputProps.onKeyDown?.(event)
          }}
          onKeyUp={(event) => {
            readCapsLock(event)
            inputProps.onKeyUp?.(event)
          }}
          onBlur={(event) => {
            setCapsLock(false)
            inputProps.onBlur?.(event)
          }}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((shown) => !shown)}
            aria-controls={id}
            // Named in full: a space inside a hidden span is dropped by some name computations ("Showpassword").
            aria-label={revealed ? messages.ui_field_password_hide_label() : messages.ui_field_password_show_label()}
            className="absolute inset-y-1 right-1 rounded-[calc(var(--radius-control)-3px)] px-3 text-sm text-foreground-secondary hover:bg-surface hover:text-ink disabled:opacity-55"
          >
            {revealed ? messages.ui_field_password_hide() : messages.ui_field_password_show()}
          </button>
        )}
      </div>
      {password && capsLock && (
        <p id={capsId} role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-warning-text">
          {messages.ui_field_caps_lock()}
        </p>
      )}
      {error ? (
        <>
          <FieldError id={errorId} message={error} />
          {action && <div className="mt-1 text-sm">{action}</div>}
        </>
      ) : (
        hint && (
          // A div, so a hint can hold more than a line of text (the password meter).
          <div id={hintId} className="mt-1.5 text-xs text-foreground-muted">
            {hint}
          </div>
        )
      )}
    </div>
  )
}
