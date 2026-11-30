import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { AiPreferences } from '~/components/ai/AiPreferences'
import { AnalyticsPreference } from '~/components/app/AnalyticsConsent'
import Avatar from '~/components/auth/Avatar'
import { RecoveryCodePanel } from '~/components/auth/RecoveryCode'
import { Segmented, SelectField } from '~/components/dashboard/QuickAdd'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import Field from '~/components/ui/Field'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import Illustration from '~/components/ui/Illustration'
import { useToast } from '~/components/ui/Toast'
import { useAuth } from '~/hooks/useAuth'
import { useAuthForm } from '~/hooks/useAuthForm'
import { useSpending } from '~/hooks/useSpending'
import { deleteAccountSchema, passwordChangeSchema, profileUpdateSchema, type User } from '~/lib/auth'
import { changePassword, deleteAccount, makeRecoveryCode, sessionCount, signOutOtherSessions, updateProfile } from '~/lib/auth-client'
import { mocksEnabled } from '~/lib/env'
import { track } from '~/lib/analytics'
import { formatDayYear, formatRelativeTime, todayIso } from '~/lib/dates'
import { formatCount } from '~/lib/money'
import { setPreferences, usePreferences } from '~/lib/preferences'
import { exportCsv } from '~/lib/spending/client'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Period } from '~/lib/spending/schema'
import { getThemePreference, setThemePreference, themeStore, type ThemePreference } from '~/lib/theme'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'

export const Route = createFileRoute('/dashboard/profile')({
  head: () => ({ meta: [{ title: 'Profile · ORORA' }] }),
  component: ProfilePage,
})

const memberSince = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')

/** Three columns split by hairlines on large screens; on small ones the sections scroll inside this panel, never the page. */
function ProfilePage() {
  const auth = useAuth()
  const { user: fallback } = useSpending()
  const user = auth.status === 'authenticated' ? auth.user : fallback

  return (
    <div className="scroll-area min-h-0 flex-1 border-t border-border-light">
      <div className="grid min-h-full grid-cols-1 divide-y divide-border-light lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <div className="flex flex-col divide-y divide-border-light">
          <ProfileCard user={user} />
          <PreferencesCard />
        </div>
        <div className="flex flex-col divide-y divide-border-light">
          <SecurityCard user={user} />
          <DangerCard user={user} />
        </div>
        <DataCard userId={user.id} />
      </div>
    </div>
  )
}

function Section({ id, title, children, className = '' }: { id: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={`px-5 py-6 sm:px-7 lg:px-10 lg:py-7 ${className}`}>
      <h2 id={id} className="font-display text-xl font-bold text-ink">
        {title}
      </h2>
      {children}
    </section>
  )
}

function ProfileCard({ user }: { user: User }) {
  const [editing, setEditing] = useState(false)
  return (
    <Section id="profile-title" title="Your details">
      <div className="mt-3 flex items-center gap-3">
        <Avatar name={user.name} className="size-14 text-xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold text-ink">{user.name}</p>
          <p className="truncate text-sm text-foreground-secondary">{user.email}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-foreground-secondary">Member since</dt>
          <dd className="font-semibold text-ink">{memberSince.format(new Date(user.createdAt))}</dd>
        </div>
        <div>
          <dt className="text-foreground-secondary">Customer ID</dt>
          <dd className="truncate font-mono text-xs leading-5 font-semibold text-ink">{user.id}</dd>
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
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(profileUpdateSchema, async (values) => {
    await updateProfile(values)
    onDone()
    notify({ message: 'Your details are updated' })
  })
  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <Field id="name" label="Full name" autoComplete="name" defaultValue={user.name} required error={errorFor('name')} data-autofocus />
          <Field id="email" label="Email" type="email" autoComplete="email" defaultValue={user.email} required error={errorFor('email')} />
        </div>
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

function PreferencesCard() {
  const { defaultPeriod, shortcuts } = usePreferences()
  // Re-render when the theme changes elsewhere (header toggle, OS switch).
  useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  const [theme, setTheme] = useState<ThemePreference>(() => getThemePreference())
  return (
    <Section id="preferences-title" title="Preferences">
      <p className="mt-0.5 text-sm text-foreground-secondary">Saved on this device.</p>
      <div className="mt-3">
        <Segmented
          label="Appearance"
          value={theme}
          onChange={(v) => {
            setTheme(v as ThemePreference)
            setThemePreference(v as ThemePreference)
          }}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'Auto' },
          ]}
        />
      </div>
      <SelectField
        id="default-period"
        label="Open the dashboard on"
        value={defaultPeriod}
        onChange={(v) => setPreferences({ defaultPeriod: v as Period })}
        options={PERIOD_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
      />
      {/* Touch screens have no keyboard to press it on. */}
      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm pointer-coarse:hidden">
        <input
          type="checkbox"
          checked={shortcuts}
          onChange={(e) => setPreferences({ shortcuts: e.target.checked })}
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
        />
        <span>
          <span className="font-semibold text-ink">Keyboard shortcut</span>
          <span className="block text-foreground-secondary">
            Press <kbd className="rounded border border-border px-1 font-mono text-xs">N</kbd> anywhere to add a transaction.
          </span>
        </span>
      </label>
    </Section>
  )
}

/** Shared demo accounts can't be changed: say so where the controls are turned off. */
function DemoNote() {
  return <p className="mt-2 text-xs text-foreground-muted">This is the shared demo account, so it can’t be changed. Create your own account to try this.</p>
}

function SecurityCard({ user }: { user: User }) {
  const { notify } = useToast()
  const auth = useAuth()
  const navigate = useNavigate()
  const [changing, setChanging] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [devices, setDevices] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    sessionCount()
      .then((n) => !cancelled && setDevices(n))
      .catch(() => !cancelled && setDevices(null))
    return () => {
      cancelled = true
    }
  }, [])

  async function signOutOthers() {
    setBusy(true)
    setError(null)
    try {
      const ended = await signOutOtherSessions()
      setDevices(1)
      notify({ message: ended ? `Signed out ${ended} other ${ended === 1 ? 'device' : 'devices'}` : 'No other devices were signed in' })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section id="security-title" title="Sign-in & security">
      <ul className="mt-3 divide-y divide-border-light text-sm">
        <li className="flex items-center justify-between gap-3 py-3">
          <div>
            <p className="font-semibold text-ink">Password</p>
            <p className="text-foreground-secondary">Use at least 8 characters.</p>
          </div>
          <button type="button" onClick={() => setChanging(true)} disabled={user.demo} className="btn btn-secondary shrink-0 px-3 text-sm">
            <Icon name="key" className="size-4" />
            Change
          </button>
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <div>
            <p className="font-semibold text-ink">Recovery code</p>
            <p className="text-foreground-secondary">Resets your password if you forget it.</p>
          </div>
          <button type="button" onClick={() => setRenewing(true)} disabled={user.demo} className="btn btn-secondary shrink-0 px-3 text-sm">
            <Icon name="refresh" className="size-4" />
            New code
          </button>
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <div>
            <p className="font-semibold text-ink">Signed-in devices</p>
            <p className="text-foreground-secondary">
              {devices === null ? 'Checking…' : devices === 1 ? 'Only this device' : `${devices} devices, including this one`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutOthers()}
            disabled={busy || devices === 1 || user.demo}
            className="btn btn-secondary shrink-0 px-3 text-sm"
          >
            {busy ? 'Signing out…' : 'Sign out others'}
          </button>
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <p className="font-semibold text-ink">This device</p>
          <button
            type="button"
            onClick={() => void auth.logout().then(() => navigate({ to: '/', replace: true }))}
            className="btn btn-ghost shrink-0 px-3 text-sm"
          >
            <Icon name="logout" className="size-4" />
            Sign out
          </button>
        </li>
      </ul>
      {user.demo && <DemoNote />}
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}
      <Dialog open={changing} onClose={() => setChanging(false)} title="Change your password">
        {changing && <ChangePasswordForm onDone={() => setChanging(false)} />}
      </Dialog>
      <Dialog open={renewing} onClose={() => setRenewing(false)} title="New recovery code">
        {renewing && <NewRecoveryCodeForm email={user.email} onDone={() => setRenewing(false)} />}
      </Dialog>
    </Section>
  )
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const { notify } = useToast()
  const [mismatch, setMismatch] = useState<string | null>(null)
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(passwordChangeSchema, async (values) => {
    const ended = await changePassword(values)
    onDone()
    notify({
      message: ended
        ? `Password changed. ${ended} other ${ended === 1 ? 'device was' : 'devices were'} signed out.`
        : 'Password changed',
    })
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget)
    if (data.get('newPassword') !== data.get('confirmPassword')) {
      event.preventDefault()
      setMismatch('The two new passwords don’t match')
      return
    }
    setMismatch(null)
    void handleSubmit(event)
  }
  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <Field
            id="currentPassword"
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            error={errorFor('currentPassword')}
            data-autofocus
          />
          <Field id="newPassword" label="New password" type="password" autoComplete="new-password" minLength={8} required error={errorFor('newPassword')} />
          <Field id="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" required error={mismatch ?? undefined} />
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary px-5">
          {pending ? 'Saving…' : 'Change password'}
        </button>
      </DialogFooter>
    </form>
  )
}

/** Asks for the password, then shows a new recovery code once. The old code stops working. */
function NewRecoveryCodeForm({ email, onDone }: { email: string; onDone: () => void }) {
  const [code, setCode] = useState<string | null>(null)
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    setCode(await makeRecoveryCode(password))
  })
  if (code) {
    return (
      <>
        <DialogBody>
          <RecoveryCodePanel code={code} email={email} />
        </DialogBody>
        <DialogFooter>
          <button type="button" onClick={onDone} className="btn btn-primary px-5">
            Done
          </button>
        </DialogFooter>
      </>
    )
  }
  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <p className="text-sm text-foreground-secondary">Your old recovery code will stop working. Enter your password to make a new one.</p>
          <Field id="password" label="Password" type="password" autoComplete="current-password" required error={errorFor('password')} data-autofocus />
        </div>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary px-5">
          {pending ? 'Making…' : 'Make a new code'}
        </button>
      </DialogFooter>
    </form>
  )
}

/** What's stored, on this device and in the account's backup, how it's protected, and controls to refresh, export or remove it. */
function DataCard({ userId }: { userId: string }) {
  const { sync, activity, backup, user } = useSpending()
  const backedUp = !user.demo
  const { notify } = useToast()
  const [state, setState] = useState<{ meta: VaultMeta | undefined; bytes: number } | null>(null)
  const [busy, setBusy] = useState<'export' | 'clear' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    try {
      const [meta, bytes] = await Promise.all([vaultDb.getMeta(userId), vaultDb.size(userId)])
      setState({ meta, bytes })
    } catch (e) {
      setError(errorText(e))
    }
  }

  useEffect(() => {
    if (activity === null) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, activity])

  async function download() {
    setBusy('export')
    setError(null)
    try {
      const { csv, count } = await exportCsv(userId)
      const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `orora-transactions-${todayIso()}.csv`
      link.click()
      track('data_exported')
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      notify({ message: `Exported ${formatCount(count)} transactions` })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  async function clear() {
    setBusy('clear')
    setError(null)
    try {
      await vaultDb.clear(userId)
      setConfirming(false)
      await refresh()
      notify({
        message: backedUp
          ? 'Removed from this device. It comes back from your bank and your backup next time.'
          : 'Removed from this device. Bank data will sync again next time.',
      })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const meta = state?.meta
  return (
    <section aria-labelledby="data-title" className="flex min-h-0 flex-col px-5 py-6 sm:px-7 lg:px-10 lg:py-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="data-title" className="font-display text-xl font-bold text-ink">
            Your data
          </h2>
          <p className="mt-0.5 text-sm text-foreground-secondary">
            {backedUp
              ? 'Kept on this device, encrypted, so the app opens fast. Your budgets, goals, category changes and the transactions you add are also backed up to your account, sealed the same way, so they follow you to any device.'
              : 'Kept on this device, encrypted, so the app opens fast. The demo account isn’t backed up: changes stay on this device.'}
          </p>
        </div>
        <Illustration name="padlock" className="-mt-1 -mr-1 w-16 shrink-0" />
      </div>

      <ul className="mt-3 flex flex-col gap-1.5 text-sm text-foreground-secondary">
        {[
          'Encrypted in this browser with AES-256-GCM before it’s stored or backed up',
          'Only your password or recovery code can unlock it; ORORA’s server keeps the backup but never sees them, your key or your data',
          'Each record is bound to your account and slot, so it can’t be swapped or altered unnoticed',
        ].map((point) => (
          <li key={point} className="flex gap-2">
            <Icon name="shield" className="mt-0.5 size-4 shrink-0 text-success-text" />
            {point}
          </li>
        ))}
      </ul>

      <dl className="mt-4 grid grid-cols-2 gap-2 rounded-control bg-surface p-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-foreground-secondary">Last synced</dt>
          <dd className="font-semibold text-ink">{meta ? formatRelativeTime(meta.syncedAt) : state ? 'Never' : '…'}</dd>
        </div>
        <div>
          <dt className="text-xs text-foreground-secondary">Bank transactions</dt>
          <dd className="font-semibold text-ink">{meta ? formatCount(meta.transactions) : state ? '0' : '…'}</dd>
        </div>
        <div>
          <dt className="text-xs text-foreground-secondary">Backup</dt>
          <dd className="font-semibold text-ink">
            {!backedUp ? 'Off for the demo' : backup === 'on' ? 'Up to date' : backup === 'unreachable' ? 'Not reachable' : '…'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-foreground-secondary">Encrypted size</dt>
          <dd className="font-semibold text-ink">{state ? `${formatCount(Math.ceil(state.bytes / 1024))} KB` : '…'}</dd>
        </div>
      </dl>
      {meta && <p className="mt-1.5 text-xs text-foreground-muted">History from {formatDayYear(meta.historyFrom)}</p>}
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}
      <AnalyticsPreference />
      <AiPreferences />

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sync} disabled={activity !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="refresh" className={`size-4 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
            {activity === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
          <button type="button" onClick={() => void download()} disabled={busy !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="download" className="size-4" />
            {busy === 'export' ? 'Preparing…' : 'Export CSV'}
          </button>
          {!confirming && (
            <button type="button" onClick={() => setConfirming(true)} disabled={busy !== null} className="btn btn-ghost px-3 text-sm">
              <Icon name="trash" className="size-4" />
              Remove from device
            </button>
          )}
        </div>
        {confirming && (
          <div className="rounded-control border border-danger/30 bg-danger-soft p-3 text-sm text-danger-text">
            <p className="font-semibold">Remove everything stored in this browser?</p>
            <p className="mt-1">
              {backedUp
                ? 'Your bank data and your backup stay with your account: both come back the next time you open ORORA here.'
                : 'Bank data syncs again, but transactions you added or imported, budgets, goals and category changes can’t be recovered. Export a CSV first if you want a copy.'}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => void clear()} disabled={busy !== null} className="btn btn-danger px-3 text-sm">
                {busy === 'clear' ? 'Removing…' : 'Remove data'}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost px-3 text-sm">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function DangerCard({ user }: { user: User }) {
  const userId = user.id
  const [open, setOpen] = useState(false)
  return (
    <Section id="danger-title" title="Close your account">
      <p className="mt-1 text-sm text-foreground-secondary">
        Deletes your ORORA profile and your backup, disconnects your banks and removes everything stored on this device.
      </p>
      <button type="button" onClick={() => setOpen(true)} disabled={user.demo} className="btn btn-danger mt-3 px-4 text-sm">
        Close account
      </button>
      {user.demo && <DemoNote />}
      <Dialog open={open} onClose={() => setOpen(false)} title="Close your account?" description="This can’t be undone.">
        {open && <DeleteAccountForm userId={userId} onCancel={() => setOpen(false)} />}
      </Dialog>
    </Section>
  )
}

function DeleteAccountForm({ userId, onCancel }: { userId: string; onCancel: () => void }) {
  const navigate = useNavigate()
  const { handleSubmit, errorFor, formError, pending } = useAuthForm(deleteAccountSchema, async ({ password }) => {
    await deleteAccount(password)
    // The server confirmed the password and removed the account; now clear this device too.
    await vaultDb.clear(userId).catch(() => undefined)
    if (mocksEnabled) (await import('~/mocks/db')).mockDb.forgetUser(userId)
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
