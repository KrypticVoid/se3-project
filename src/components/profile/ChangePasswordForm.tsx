import { NewPasswordField } from '~/components/auth/NewPasswordField'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { useAuthForm } from '~/hooks/useAuthForm'
import { useToast } from '~/hooks/useToast'
import { passwordChangeFormSchema, type User } from '~/lib/auth'
import { changePassword } from '~/lib/auth-client'
import { m } from '~/paraglide/messages.js'

export function ChangePasswordForm({ user, onDone }: { user: User; onDone: () => void }) {
  const { notify } = useToast()
  const { formProps, errorFor, formError, pending } = useAuthForm(
    passwordChangeFormSchema,
    async ({ currentPassword, newPassword }) => {
      const ended = await changePassword({ currentPassword, newPassword })
      onDone()
      notify({
        message: ended ? m.profile_password_changed_others({ count: ended }) : m.profile_password_changed(),
      })
    },
    { linked: { newPassword: ['confirmPassword'] } },
  )
  return (
    <form {...formProps} className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
            <legend className="sr-only">{m.profile_password_legend()}</legend>
            <Field
              id="currentPassword"
              label={m.profile_password_current_label()}
              type="password"
              autoComplete="current-password"
              required
              error={errorFor('currentPassword')}
              data-autofocus
            />
            <NewPasswordField
              id="newPassword"
              label={m.profile_password_new_label()}
              hint={m.profile_password_new_hint()}
              error={errorFor('newPassword')}
              personal={[user.name, user.email]}
            />
            <Field id="confirmPassword" label={m.profile_password_confirm_label()} type="password" autoComplete="new-password" required error={errorFor('confirmPassword')} />
          </fieldset>
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          {m.common_cancel()}
        </button>
        <button type="submit" aria-disabled={pending} className="btn btn-primary px-5">
          {pending ? m.common_saving() : m.profile_password_submit()}
        </button>
      </DialogFooter>
    </form>
  )
}
