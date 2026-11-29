import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import Illustration from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { recoverInputSchema, type User } from '~/lib/auth'
import { recoverAccount } from '~/lib/auth-client'

type RecoverProps = {
  onSuccess: (user: User) => void
  onBack: () => void
}

/** Forgot password: the recovery code from sign-up sets a new password, and keeps the data. */
export default function Recover({ onSuccess, onBack }: RecoverProps) {
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(recoverInputSchema, async (values) => {
    onSuccess(await recoverAccount(values))
  })

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">Reset your password</h2>
          <p className="mt-1 text-sm text-foreground-secondary">Use the recovery code you saved when you joined.</p>
        </div>
        <Illustration name="padlock" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <FormAlert message={formError} />
        <Field id="email" label="Email" type="email" autoComplete="email" required error={errorFor('email')} />
        <Field
          id="code"
          label="Recovery code"
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          required
          error={errorFor('code')}
        />
        <div>
          <Field
            id="newPassword"
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            error={errorFor('newPassword')}
          />
          {!errorFor('newPassword') && (
            <p className="mt-1.5 text-xs text-foreground-muted">At least 8 characters. Other devices will be signed out.</p>
          )}
        </div>
        <button type="submit" className="btn btn-primary mt-2 w-full px-5 py-3" disabled={pending}>
          {pending ? 'Unlocking…' : 'Reset password'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary">
        Remembered it?{' '}
        <button type="button" onClick={onBack} className="font-semibold text-accent-text hover:underline">
          Sign in
        </button>
      </p>
    </div>
  )
}
