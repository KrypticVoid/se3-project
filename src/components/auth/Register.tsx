import { useEffect, useRef, useState, type FormEvent } from 'react'
import { StartChoice } from '~/components/onboarding/StartChoice'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { Illustration } from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { track } from '~/lib/analytics'
import { ApiError } from '~/lib/api'
import { registerFormSchema, type User } from '~/lib/auth'
import { register, type RegisterStage } from '~/lib/auth-client'
import { rememberStartWith, type StartWith } from '~/lib/onboarding'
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

/** Two parts in one form: their details, then whether to connect a bank now (either answer creates the account). */
export function Register({ onSuccess, onSwitchToLogin, onOpening }: RegisterProps) {
  const [stage, setStage] = useState<RegisterStage | null>(null)
  const [part, setPart] = useState<'details' | 'bank'>('details')
  // Which answer was pressed, read when the form sends.
  const startWith = useRef<StartWith>('bank')
  const bankHeading = useRef<HTMLHeadingElement>(null)
  const { formProps, formRef, check, errorFor, errorCode, formError, pending } = useAuthForm(
    registerFormSchema,
    async ({ name, email, password }) => {
      // Kept on this device for the welcome; set first, because the page moves on as the account opens.
      rememberStartWith(startWith.current)
      track('signup_bank_choice', { choice: startWith.current === 'bank' ? 'now' : 'later' })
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
        // A field to fix (the email is taken): back to the details, where the hook focuses it.
        if (error instanceof ApiError && Object.keys(error.fields).length) setPart('details')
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

  useEffect(() => {
    if (part === 'bank') bankHeading.current?.focus()
  }, [part])

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (part === 'bank') return formProps.onSubmit(event)
    event.preventDefault()
    if (check(event.currentTarget)) setPart('bank')
  }

  const answer = (choice: StartWith) => ({
    submit: true,
    busy: pending,
    onClick: () => {
      startWith.current = choice
    },
  })

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 data-auth-heading tabIndex={-1} className="font-display text-2xl font-normal text-ink outline-none">
            {messages.auth_register_title()}
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">
            {messages.auth_register_part_line({ part: part === 'details' ? 1 : 2, total: 2 })}
            {' · '}
            {part === 'details' ? messages.auth_register_subtitle() : messages.auth_register_bank_subtitle()}
          </p>
        </div>
        {/* Negative margins keep the header the same height as without the art. */}
        <Illustration name="card" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form {...formProps} onSubmit={onSubmit} className="mt-5 flex flex-col gap-4 sm:mt-6 short:mt-4 short:gap-3">
        <FormAlert message={formError} />
        {/* Hidden, not removed, in part 2: the form still sends these. */}
        <fieldset hidden={part !== 'details'} disabled={pending} className="flex min-w-0 flex-col gap-4 short:gap-3">
          <legend className="sr-only">{messages.auth_register_legend()}</legend>
          <Field id="name" label={messages.auth_register_name_label()} autoComplete="name" enterKeyHint="next" required error={errorFor('name')} />
          <Field
            id="email"
            label={messages.auth_email_label()}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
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
          <Field
            id="confirmPassword"
            label={messages.auth_register_confirm_label()}
            type="password"
            autoComplete="new-password"
            enterKeyHint="next"
            required
            error={errorFor('confirmPassword')}
          />
        </fieldset>
        {part === 'details' ? (
          <button type="submit" className="btn btn-primary mt-1 w-full px-5 py-3">
            {messages.auth_register_continue()}
          </button>
        ) : (
          <div>
            <h3 ref={bankHeading} tabIndex={-1} className="font-display text-xl text-ink outline-none">
              {messages.auth_register_bank_title()}
            </h3>
            <p className="mt-1 text-sm text-foreground-secondary">{messages.auth_register_bank_body()}</p>
            {/* Either answer creates the account: one tap, not a choice and then a button. Not disabled while busy, which would drop focus. */}
            <div className="mt-4 flex flex-col gap-2.5">
              <StartChoice
                illustration="card"
                title={messages.auth_register_bank_now_title()}
                line={pending && startWith.current === 'bank' ? busyText : messages.auth_register_bank_now_line()}
                {...answer('bank')}
              />
              <StartChoice
                illustration="receipt"
                title={messages.auth_register_bank_later_title()}
                line={pending && startWith.current === 'manual' ? busyText : messages.auth_register_bank_later_line()}
                quiet
                {...answer('manual')}
              />
            </div>
            <button
              type="button"
              onClick={() => setPart('details')}
              disabled={pending}
              className="inline-action mt-3 text-sm font-medium text-foreground-secondary underline underline-offset-2 hover:text-ink"
            >
              {messages.auth_register_change_details()}
            </button>
          </div>
        )}
        <p role="status" className="sr-only">
          {pending ? busyText : ''}
        </p>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary short:mt-3">
        {messages.auth_register_have_account()}{' '}
        <button type="button" onClick={() => onSwitchToLogin()} className="font-medium text-accent-text hover:underline">
          {messages.auth_switch_to_signin()}
        </button>
      </p>
    </div>
  )
}
