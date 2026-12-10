import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { Illustration } from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { recoverFormSchema, type User } from '~/lib/auth'
import { recoverAccount } from '~/lib/auth-client'
import * as messages from '~/paraglide/messages.js'
import { NewPasswordField } from './NewPasswordField'

type RecoverProps = {
  onSuccess: (user: User) => void
  onBack: () => void
}

/** Forgot password: the recovery code from sign-up sets a new password and keeps the data. */
export function Recover({ onSuccess, onBack }: RecoverProps) {
  const { formProps, errorFor, formError, pending } = useAuthForm(
    recoverFormSchema,
    async ({ email, code, newPassword }) => {
      onSuccess(await recoverAccount({ email, code, newPassword }))
    },
    { linked: { newPassword: ['confirmPassword'] } },
  )

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 data-auth-heading tabIndex={-1} className="font-display text-2xl font-normal text-ink outline-none">
            {messages.auth_recover_title()}
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">{messages.auth_recover_subtitle()}</p>
        </div>
        <Illustration name="padlock" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form {...formProps} className="mt-5 flex flex-col gap-4 sm:mt-6 short:mt-4 short:gap-3">
        <FormAlert message={formError} />
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 short:gap-3">
          <legend className="sr-only">{messages.auth_recover_legend()}</legend>
          <Field
            id="email"
            label={messages.auth_email_label()}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            error={errorFor('email')}
          />
          <Field
            id="code"
            label={messages.auth_recover_code_label()}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={messages.auth_recover_code_placeholder()}
            required
            error={errorFor('code')}
          />
          <NewPasswordField
            id="newPassword"
            label={messages.auth_recover_password_label()}
            hint={messages.auth_recover_password_hint()}
            error={errorFor('newPassword')}
          />
          <Field id="confirmPassword" label={messages.auth_recover_confirm_label()} type="password" autoComplete="new-password" required error={errorFor('confirmPassword')} />
        </fieldset>
        <button type="submit" aria-disabled={pending} className="btn btn-primary mt-1 w-full px-5 py-3">
          {pending ? messages.auth_recover_pending() : messages.auth_recover_submit()}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary short:mt-4">
        {messages.auth_recover_remembered()}{' '}
        <button type="button" onClick={onBack} className="font-medium text-accent-text hover:underline">
          {messages.auth_switch_to_signin()}
        </button>
      </p>
    </div>
  )
}
