import { usePostHog } from '@posthog/react'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import Illustration from '~/components/ui/Illustration'
import { useAuthForm } from '~/hooks/useAuthForm'
import { registerInputSchema, type User } from '~/lib/auth'
import { register } from '~/lib/auth-client'

type RegisterProps = {
  onSuccess: (user: User) => void
  onSwitchToLogin: () => void
}

export default function Register({ onSuccess, onSwitchToLogin }: RegisterProps) {
  const posthog = usePostHog()
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(registerInputSchema, async (values) => {
    const user = await register(values)
    posthog.identify(user.id, { email: user.email, name: user.name })
    posthog.capture('user_registered')
    onSuccess(user)
  })

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">Create an account</h2>
          <p className="mt-1 text-sm text-foreground-secondary">It takes less than a minute.</p>
        </div>
        {/* Negative margins keep the header the same height as without the art. */}
        <Illustration name="card" className="-my-6 -mr-3 w-24 shrink-0" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <FormAlert message={formError} />
        <Field id="name" label="Full name" autoComplete="name" required error={errorFor('name')} />
        <Field id="email" label="Email" type="email" autoComplete="email" required error={errorFor('email')} />
        <div>
          <Field
            id="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            error={errorFor('password')}
          />
          {!errorFor('password') && <p className="mt-1.5 text-xs text-foreground-muted">At least 8 characters.</p>}
        </div>
        <button type="submit" className="btn btn-primary mt-2 w-full px-5 py-3" disabled={pending}>
          {pending ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-foreground-secondary">
        Already have an account?{' '}
        <button type="button" onClick={onSwitchToLogin} className="font-semibold text-accent-text hover:underline">
          Sign in
        </button>
      </p>
    </div>
  )
}
