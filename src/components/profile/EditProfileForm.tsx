import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { useAuthForm } from '~/hooks/useAuthForm'
import { useToast } from '~/hooks/useToast'
import { profileUpdateSchema, type User } from '~/lib/auth'
import { updateProfile } from '~/lib/auth-client'
import * as messages from '~/paraglide/messages.js'

export function EditProfileForm({ user, onDone }: { user: User; onDone: () => void }) {
  const { notify } = useToast()
  const { formProps, errorFor, formError, pending } = useAuthForm(profileUpdateSchema, async (values) => {
    // Nothing changed: no request, and no "updated" toast for something that wasn't.
    if (values.name === user.name && values.email.toLowerCase() === user.email.toLowerCase()) return onDone()
    await updateProfile(values)
    onDone()
    notify({ message: messages.profile_edit_saved() })
  })
  return (
    <form {...formProps} className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
          <legend className="sr-only">{messages.profile_edit_legend()}</legend>
          <FormAlert message={formError} />
          <Field
            id="name"
            label={messages.profile_edit_name_label()}
            autoComplete="name"
            defaultValue={user.name}
            maxLength={80}
            required
            error={errorFor('name')}
            data-autofocus
          />
          <Field
            id="email"
            label={messages.auth_email_label()}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={user.email}
            maxLength={254}
            required
            hint={messages.profile_edit_email_hint()}
            error={errorFor('email')}
          />
        </fieldset>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          {messages.common_cancel()}
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary px-5">
          {pending ? messages.common_saving() : messages.common_save()}
        </button>
      </DialogFooter>
    </form>
  )
}
