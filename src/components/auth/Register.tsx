import { useState } from 'react'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import Illustration from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { registerFormSchema, type User } from '~/lib/auth'
import { register, type RegisterStage } from '~/lib/auth-client'
import { track } from '~/lib/analytics'

type RegisterProps = {
  onSuccess: (user: User) => void
  /** Sign in instead, with the email typed here (when it already has an account). */
  onSwitchToLogin: (email?: string) => void
  /** The account exists and is opening on this device, so the panel can say so instead of "Welcome back". */
  onOpening?: () => void
}

/** Making an account takes a few seconds (the password is stretched here, on purpose slowly): say what's happening. */
const STAGE_TEXT: Record<RegisterStage, string> = {
  securing: 'Securing your account…',
  creating: 'Creating your account…',
  opening: 'Opening ORORA…',
}

export default function Register({ onSuccess, onSwitchToLogin, onOpening }: RegisterProps) {
  const [stage, setStage] = useState<RegisterStage | null>(null)
  const { formProps, formRef, errorFor, errorCode, formError, pending } = useAuthForm(
    registerFormSchema,
    async ({ name, email, password }) => {
      try {
        const user = await register(
          { name, email, password },
          {
            onStage: (next) => {
              setStage(next)
              if (next === 'opening') onOpening?.()
            },
          },
        )
        track('user_registered')
        onSuccess(user)
      } catch (error) {
        setStage(null)
        throw error
      }
    },
    { linked: { password: ['confirmPassword'] } },
  )

  const emailError = errorFor('email')
  // No "is this email free?" check before submitting: it would tell anyone which emails have accounts.
  const taken = errorCode === 'email_taken' && emailError
  const typedEmail = () => (formRef.current?.elements.namedItem('email') as HTMLInputElement | null)?.value.trim()
  const busyText = stage ? STAGE_TEXT[stage] : 'Creating your account…'

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 data-auth-heading tabIndex={-1} className="font-display text-2xl font-normal text-ink outline-none">
            Create your account
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">It takes a minute. No bank needed.</p>
        </div>
        {/* Negative margins keep the header the same height as without the art. */}
        <Illustration name="card" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form {...formProps} className="mt-5 flex flex-col gap-4 sm:mt-6 short:mt-4 short:gap-3">
        <FormAlert message={formError} />
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 short:gap-3">
          <legend className="sr-only">Your details</legend>
          <Field id="name" label="Full name" autoComplete="name" required error={errorFor('name')} />
          <Field
            id="email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            error={emailError}
            action={
              taken && (
                <button type="button" onClick={() => onSwitchToLogin(typedEmail())} className="font-medium text-accent-text hover:underline">
                  Sign in instead
                </button>
              )
            }
          />
          <Field
            id="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            revealable
            required
            hint="8 or more characters. A short phrase is easiest to remember."
            error={errorFor('password')}
          />
          <Field id="confirmPassword" label="Retype password" type="password" autoComplete="new-password" required error={errorFor('confirmPassword')} />
        </fieldset>
        {/* Not disabled while busy (that would drop focus); the form ignores a second submit instead. */}
        <button type="submit" aria-disabled={pending} className="btn btn-primary mt-1 w-full px-5 py-3">
          {pending ? busyText : 'Create account'}
        </button>
        <p role="status" className="sr-only">
          {pending ? busyText : ''}
        </p>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary short:mt-4">
        Already have an account?{' '}
        <button type="button" onClick={() => onSwitchToLogin()} className="font-medium text-accent-text hover:underline">
          Sign in
        </button>
      </p>
    </div>
  )
}
