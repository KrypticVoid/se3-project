import { useState, type ReactNode } from 'react'
import * as messages from '~/paraglide/messages.js'
import { FieldError } from './FieldError'
import { MoneyInput, type MoneyInputProps } from './MoneyInput'

type MoneyFieldProps = Omit<MoneyInputProps, 'id' | 'invalid' | 'describedBy' | 'onFiltered' | 'size'> & {
  id: string
  label: ReactNode
  error?: string
  /** A quiet line under the field; the error takes its place while there is one. */
  hint?: ReactNode
  /** Replaces the default label classes, to match the form's other labels. */
  labelClassName?: string
}

/** A labelled MoneyInput, with its error or hint, and a note while a key was left out. */
export function MoneyField({
  id,
  label,
  error,
  hint,
  className = '',
  labelClassName = 'text-sm font-medium text-ink',
  onValueChange,
  ...input
}: MoneyFieldProps) {
  const [filtered, setFiltered] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const noteId = `${id}-note`
  const note = !error && filtered
  const describedBy = error ? errorId : note ? noteId : hint ? hintId : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className={`block ${labelClassName}`}>
        {label}
      </label>
      <MoneyInput
        {...input}
        id={id}
        className="mt-1"
        invalid={Boolean(error)}
        describedBy={describedBy}
        onFiltered={() => setFiltered(true)}
        onValueChange={(text, cents, how) => {
          setFiltered(false)
          onValueChange(text, cents, how)
        }}
      />
      {/* Polite, so the note is read once without interrupting typing. */}
      <div aria-live="polite">
        {note && (
          <p id={noteId} className="mt-1 text-xs text-foreground-secondary">
            {messages.ui_money_typing_note()}
          </p>
        )}
      </div>
      {error ? (
        <FieldError id={errorId} message={error} />
      ) : (
        hint &&
        !note && (
          <div id={hintId} className="mt-1 text-xs text-foreground-secondary">
            {hint}
          </div>
        )
      )}
    </div>
  )
}
