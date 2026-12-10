import { useNavigate } from '@tanstack/react-router'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { useAuthForm } from '~/hooks/useAuthForm'
import { deleteAccountSchema } from '~/lib/auth'
import { deleteAccount } from '~/lib/auth-client'
import * as messages from '~/paraglide/messages.js'

export function DeleteAccountForm({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate()
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    // Signing out with 'account_closed' clears this device's records and the mock bank's links too.
    await deleteAccount(password)
    await navigate({ to: '/', replace: true })
  })
  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <p className="text-sm text-foreground-secondary">{messages.profile_close_confirm_body()}</p>
          <Field id="password" label={messages.auth_password_label()} type="password" autoComplete="current-password" required error={errorFor('password')} data-autofocus />
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
          {messages.profile_close_keep()}
        </button>
        <button type="submit" disabled={pending} className="btn btn-danger px-5">
          {pending ? messages.profile_close_pending() : messages.profile_close_submit()}
        </button>
      </DialogFooter>
    </form>
  )
}
