import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import Illustration from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { loginInputSchema, type User } from '~/lib/auth'
import { login } from '~/lib/auth-client'
import { mocksEnabled } from '~/lib/env'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import { track } from '~/lib/analytics'

type LoginProps = {
  onSuccess: (user: User) => void
  onSwitchToRegister: () => void
  onForgotPassword: () => void
  /** Filled in when coming from sign-up with an email that already has an account. */
  defaultEmail?: string
}

export default function Login({ onSuccess, onSwitchToRegister, onForgotPassword, defaultEmail }: LoginProps) {
  const { formProps, formRef, errorFor, formError, pending } = useAuthForm(loginInputSchema, async (values) => {
    const user = await login(values)
    track('user_logged_in')
    onSuccess(user)
  })

  function fillDemoAccount() {
    const form = formRef.current
    if (!form) return
    ;(form.elements.namedItem('email') as HTMLInputElement).value = DEMO_CREDENTIALS.email
    ;(form.elements.namedItem('password') as HTMLInputElement).value = DEMO_CREDENTIALS.password
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 data-auth-heading tabIndex={-1} className="font-display text-2xl font-normal text-ink outline-none">
            Sign in
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">Welcome back to ORORA.</p>
        </div>
        {/* Negative margins keep the header the same height as without the art. */}
        <Illustration name="key" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form {...formProps} className="mt-6 flex flex-col gap-4">
        <FormAlert message={formError} />
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 short:gap-3">
          <legend className="sr-only">Your sign-in details</legend>
          <Field
            id="email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={defaultEmail}
            required
            error={errorFor('email')}
          />
          <div>
            <Field
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              revealable
              required
              // Arriving from sign-up with the email already filled in: the password is what's left.
              autoFocus={Boolean(defaultEmail)}
              error={errorFor('password')}
            />
            <button type="button" onClick={onForgotPassword} className="mt-1.5 text-xs font-medium text-accent-text hover:underline">
              Forgot your password?
            </button>
          </div>
        </fieldset>
        <button type="submit" aria-disabled={pending} className="btn btn-primary mt-1 w-full px-5 py-3">
          {pending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary short:mt-4">
        New to ORORA?{' '}
        <button type="button" onClick={onSwitchToRegister} className="font-medium text-accent-text hover:underline">
          Create an account
        </button>
      </p>

      {mocksEnabled && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface px-3.5 py-2.5 text-xs text-foreground-secondary">
          <span>
            Demo · <span className="font-mono">{DEMO_CREDENTIALS.email}</span>
          </span>
          <button type="button" onClick={fillDemoAccount} className="font-medium text-accent-text hover:underline">
            Use demo account
          </button>
        </div>
      )}
    </div>
  )
}
