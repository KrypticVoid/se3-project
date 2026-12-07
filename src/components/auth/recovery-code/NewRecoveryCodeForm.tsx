import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { useAuthForm } from '~/hooks/useAuthForm'
import { deleteAccountSchema } from '~/lib/auth'
import { makeRecoveryCode } from '~/lib/auth-client'

/** Makes a new recovery code from the password; `inDialog` lays it out in a Dialog's body and footer. */
export function NewRecoveryCodeForm({
  inDialog = false,
  onDone,
  onCancel,
  intro = 'Your old recovery code will stop working. Enter your password to make a new one.',
  cancelLabel = 'Cancel',
}: {
  inDialog?: boolean
  onDone?: () => void
  onCancel?: () => void
  intro?: string
  cancelLabel?: string
}) {
  const { formProps, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    await makeRecoveryCode(password)
    onDone?.()
  })
  const fields = (
    <div className="flex flex-col gap-4">
      <FormAlert message={formError} />
      {intro && <p className="text-sm text-foreground-secondary">{intro}</p>}
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">Your password</legend>
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          revealable
          required
          error={errorFor('password')}
          data-autofocus
        />
      </fieldset>
    </div>
  )
  const actions = (
    <>
      {onCancel && (
        <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
          {cancelLabel}
        </button>
      )}
      <button type="submit" aria-disabled={pending} className={`btn btn-primary px-5 ${inDialog ? '' : 'w-full py-3'}`}>
        {pending ? 'Making a new code…' : 'Make a new code'}
      </button>
    </>
  )
  if (inDialog) {
    return (
      <form {...formProps} className="flex min-h-0 flex-1 flex-col">
        <DialogBody>{fields}</DialogBody>
        <DialogFooter>{actions}</DialogFooter>
      </form>
    )
  }
  return (
    <form {...formProps} className="flex flex-col gap-5">
      {fields}
      <div className="flex flex-col-reverse gap-2">{actions}</div>
    </form>
  )
}
