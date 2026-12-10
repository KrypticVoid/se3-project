import { useState } from 'react'
import { Field } from '~/components/ui/Field'
import { passwordStrength, type StrengthLevel } from '~/lib/password-strength'
import * as messages from '~/paraglide/messages.js'

// The steps filled and the word say the same as the colour, so none of it rests on colour alone.
const FILL: Record<StrengthLevel, string> = { 0: '', 1: 'bg-danger', 2: 'bg-warning', 3: 'bg-success', 4: 'bg-success' }
const TONE: Record<StrengthLevel, string> = { 0: '', 1: 'text-danger-text', 2: 'text-warning-text', 3: 'text-success-text', 4: 'text-success-text' }
const STEPS = [1, 2, 3, 4] as const

type NewPasswordFieldProps = {
  id: string
  label: string
  /** Shown until there's something to say about what's typed. */
  hint: string
  error?: string
  /** The person's name and email, when the form doesn't ask for them; its own name and email fields count too. */
  personal?: string[]
}

/** Choosing a password: a four-step strength meter and one hint at a time, until an error takes their place. */
export function NewPasswordField({ id, label, hint, error, personal = [] }: NewPasswordFieldProps) {
  const [strength, setStrength] = useState(() => passwordStrength(''))
  const { level } = strength
  return (
    <Field
      id={id}
      label={label}
      type="password"
      autoComplete="new-password"
      revealable
      required
      error={error}
      onChange={(event) => {
        const { form, value } = event.currentTarget
        const typed = ['name', 'email'].flatMap((name) => {
          const field = form?.elements.namedItem(name)
          return field instanceof HTMLInputElement && field.value ? [field.value] : []
        })
        setStrength(passwordStrength(value, [...personal, ...typed]))
      }}
      hint={
        <>
          <div className="flex items-center gap-3" aria-hidden="true">
            <div className="grid flex-1 grid-cols-4 gap-1">
              {STEPS.map((step) => (
                <span
                  key={step}
                  className={`h-1 rounded-full transition-colors duration-200 motion-reduce:transition-none ${step <= level ? FILL[level] : 'bg-border'}`}
                />
              ))}
            </div>
            {/* Sized for the longest word even when empty, so nothing shifts as it changes. */}
            <span className={`h-4 min-w-[4.75rem] text-right font-medium ${TONE[level]}`}>{strength.label}</span>
          </div>
          {/* Read out when it changes, so the meter isn't sight-only. */}
          <p aria-live="polite" className="mt-1">
            {strength.label && <span className="sr-only">{messages.auth_strength_label({ level: strength.label })} </span>}
            {strength.hint || hint}
          </p>
        </>
      }
    />
  )
}
