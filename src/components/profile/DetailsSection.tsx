import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import Avatar from '~/components/auth/Avatar'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useToast } from '~/components/ui/Toast'
import { useAuthForm } from '~/hooks/useAuthForm'
import { deleteAccountSchema, profileUpdateSchema, type User } from '~/lib/auth'
import { deleteAccount, updateProfile } from '~/lib/auth-client'
import { DemoNote, Section } from './parts'

const memberSince = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })

/** Who's signed in: name and email, how long they've been here, their customer ID, and a way to change the first two. */
export function DetailsSection({ user, className }: { user: User; className?: string }) {
  const [editing, setEditing] = useState(false)
  return (
    <Section id="details-title" title="Your details" className={className}>
      <div className="mt-3 flex items-center gap-3">
        <Avatar name={user.name} className="size-14 text-xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-lg text-ink">{user.name}</p>
          <p className="truncate text-sm text-foreground-secondary">{user.email}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-foreground-muted">Member since</dt>
          <dd className="text-ink">{memberSince.format(new Date(user.createdAt))}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-foreground-muted">Customer ID</dt>
          <dd className="truncate font-mono text-xs leading-5 text-ink">{user.id}</dd>
        </div>
      </dl>
      <button type="button" onClick={() => setEditing(true)} disabled={user.demo} className="btn btn-secondary mt-4 px-4 text-sm">
        <Icon name="pencil" className="size-4" />
        Edit details
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit your details">
        {editing && <EditProfileForm user={user} onDone={() => setEditing(false)} />}
      </Dialog>
    </Section>
  )
}

function EditProfileForm({ user, onDone }: { user: User; onDone: () => void }) {
  const { notify } = useToast()
  // formProps checks a field when it's left and again as it's fixed, like the sign-up form.
  const { formProps, errorFor, formError, pending } = useAuthForm(profileUpdateSchema, async (values) => {
    // Nothing changed: no request, no "updated" toast for something that wasn't.
    if (values.name === user.name && values.email.toLowerCase() === user.email.toLowerCase()) return onDone()
    await updateProfile(values)
    onDone()
    notify({ message: 'Your details are updated' })
  })
  return (
    <form {...formProps} className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
          <legend className="sr-only">Your details</legend>
          <FormAlert message={formError} />
          <Field
            id="name"
            label="Full name"
            autoComplete="name"
            defaultValue={user.name}
            maxLength={80}
            required
            error={errorFor('name')}
            data-autofocus
          />
          <Field
            id="email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={user.email}
            maxLength={254}
            required
            hint="You’ll sign in with this email."
            error={errorFor('email')}
          />
        </fieldset>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary px-5">
          {pending ? 'Saving…' : 'Save'}
        </button>
      </DialogFooter>
    </form>
  )
}

/** Closing the account for good: last in the data column on large screens, under the details on phones. */
export function CloseAccountSection({ user, className }: { user: User; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Section id="close-title" title="Close your account" className={className}>
      <p className="mt-1 text-sm text-foreground-secondary">
        Deletes your ORORA profile and your backup, disconnects your banks and removes everything stored on this device.
      </p>
      <button type="button" onClick={() => setOpen(true)} disabled={user.demo} className="btn btn-danger mt-3 px-4 text-sm">
        Close account
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={open} onClose={() => setOpen(false)} title="Close your account?" description="This can’t be undone.">
        {open && <DeleteAccountForm onCancel={() => setOpen(false)} />}
      </Dialog>
    </Section>
  )
}

function DeleteAccountForm({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate()
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    // Once the server has removed the account, signing out ('account_closed') clears this device too:
    // the sealed records (src/lib/vault-db.ts) and the mock bank's links (src/lib/auth-client.ts).
    await deleteAccount(password)
    await navigate({ to: '/', replace: true })
  })
  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <p className="text-sm text-foreground-secondary">
            Your profile, bank connections, budgets, goals and the transactions you added will be deleted. Enter your password
            to confirm.
          </p>
          <Field id="password" label="Password" type="password" autoComplete="current-password" required error={errorFor('password')} data-autofocus />
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
          Keep my account
        </button>
        <button type="submit" disabled={pending} className="btn btn-danger px-5">
          {pending ? 'Closing…' : 'Close account'}
        </button>
      </DialogFooter>
    </form>
  )
}
