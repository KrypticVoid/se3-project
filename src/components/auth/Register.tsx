import { useState } from 'react'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { Illustration } from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { track } from '~/lib/analytics'
import { registerFormSchema, type User } from '~/lib/auth'
import { register, type RegisterStage } from '~/lib/auth-client'
import * as messages from '~/paraglide/messages.js'
import { NewPasswordField } from './NewPasswordField'

type RegisterProps = {
  onSuccess: (user: User) => void
  /** Sign in instead, with the email typed here. */
  onSwitchToLogin: (email?: string) => void
  /** The account exists and is opening, so the panel says so instead of "Welcome back". */
  onOpening?: () => void
}

// Stretching the password is slow on purpose, so say what's happening.
const STAGE_TEXT: Record<RegisterStage, () => string> = {
  securing: messages.auth_register_stage_securing,
  creating: messages.auth_register_stage_creating,
  opening: messages.auth_register_stage_opening,
}

export function Register({ onSuccess, onSwitchToLogin, onOpening }: RegisterProps) {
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
  const busyText = stage ? STAGE_TEXT[stage]() : messages.auth_register_stage_creating()

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 data-auth-heading tabIndex={-1} className="font-display text-2xl font-normal text-ink outline-none">
            {messages.auth_register_title()}
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">{messages.auth_register_subtitle()}</p>
        </div>
        {/* Negative margins keep the header the same height as without the art. */}
        <Illustration name="card" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form {...formProps} className="mt-5 flex flex-col gap-4 sm:mt-6 short:mt-4 short:gap-3">
        <FormAlert message={formError} />
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 short:gap-3">
          <legend className="sr-only">{messages.auth_register_legend()}</legend>
          <Field id="name" label={messages.auth_register_name_label()} autoComplete="name" required error={errorFor('name')} />
          <Field
            id="email"
            label={messages.auth_email_label()}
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
                  {messages.auth_register_signin_instead()}
                </button>
              )
            }
          />
          <NewPasswordField
            id="password"
            label={messages.auth_password_label()}
            hint={messages.auth_register_password_hint()}
            error={errorFor('password')}
          />
          <Field id="confirmPassword" label={messages.auth_register_confirm_label()} type="password" autoComplete="new-password" required error={errorFor('confirmPassword')} />
        </fieldset>
        {/* Not disabled while busy, which would drop focus; the form ignores a second submit. */}
        <button type="submit" aria-disabled={pending} className="btn btn-primary mt-1 w-full px-5 py-3">
          {pending ? busyText : messages.auth_register_submit()}
        </button>
        <p role="status" className="sr-only">
          {pending ? busyText : ''}
        </p>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary short:mt-4">
        {messages.auth_register_have_account()}{' '}
        <button type="button" onClick={() => onSwitchToLogin()} className="font-medium text-accent-text hover:underline">
          {messages.auth_switch_to_signin()}
        </button>
      </p>
    </div>
  )
}
