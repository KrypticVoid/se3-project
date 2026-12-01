import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import Illustration from '~/components/ui/Illustration'
import { approveConnection, linkAccounts, listInstitutions, startConnection } from '~/lib/banking/client'
import { CONSENT_DAYS, CONSENT_SCOPES, ORORA_INSTITUTION, type Connection, type Institution } from '~/lib/banking/schema'
import { formatMoney } from '~/lib/money'
import { track } from '~/lib/analytics'
import type { Account } from '~/lib/spending/schema'

type Step = 'choose' | 'consent' | 'approve' | 'accounts' | 'done'
const STEPS: { id: Step; label: string }[] = [
  { id: 'choose', label: 'Bank' },
  { id: 'consent', label: 'Consent' },
  { id: 'approve', label: 'Approve' },
  { id: 'accounts', label: 'Accounts' },
]

const KIND_LABELS = { cheque: 'Everyday account', credit: 'Credit card', savings: 'Savings' } as const

/** Bank initials on a neutral tile: no logos, so no one's branding is borrowed. */
export function BankBadge({ initials, className = 'size-10 text-sm' }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-control border border-border-light bg-surface font-display font-bold text-ink ${className}`}
    >
      {initials}
    </span>
  )
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')

/**
 * A bank's accounts as checkboxes: which ones ORORA syncs. Used when first
 * connecting a bank, and again later from Accounts to change the choice.
 */
export function AccountChoices({
  accounts,
  selected,
  onChange,
  children,
  error,
}: {
  accounts: Account[]
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  /** The legend: what the customer is choosing. */
  children: ReactNode
  /** What to fix (no account chosen), under the list and read out with it. */
  error?: string
}) {
  const errorId = useId()
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm text-foreground-secondary">{children}</legend>
      <ul className="mt-3 flex flex-col gap-2">
        {accounts.map((account) => (
          <li key={account.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-control border border-border-light p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-bg">
              <input
                type="checkbox"
                checked={selected.has(account.id)}
                onChange={(e) => {
                  const next = new Set(selected)
                  if (e.target.checked) next.add(account.id)
                  else next.delete(account.id)
                  onChange(next)
                }}
                className="size-4 accent-[var(--color-accent)]"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-ink">{account.name}</span>
                <span className="block text-xs text-foreground-muted">
                  {KIND_LABELS[account.kind]} ·· {account.mask}
                </span>
              </span>
              {account.balance !== null && <span className="num text-sm text-ink">{formatMoney(account.balance)}</span>}
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-danger-text">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/**
 * Open-banking style connection, simulated end to end: pick a bank, agree to
 * read-only access, approve it "at the bank" (no password ever entered here),
 * then choose which accounts to bring in.
 */
export function ConnectBankDialog({
  open,
  resume,
  onClose,
  onConnected,
}: {
  open: boolean
  /** A pending connection to finish. */
  resume?: Connection
  onClose: () => void
  onConnected: (connection: Connection) => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Connect a bank"
      description="Bring your accounts into ORORA with read-only access."
      size="wide"
    >
      {open && <ConnectFlow resume={resume} onClose={onClose} onConnected={onConnected} />}
    </Dialog>
  )
}

function ConnectFlow({
  resume,
  onClose,
  onConnected,
}: {
  resume?: Connection
  onClose: () => void
  onConnected: (connection: Connection) => void
}) {
  const [step, setStep] = useState<Step>(resume ? 'approve' : 'choose')
  const [institutions, setInstitutions] = useState<Institution[] | null>(null)
  const [query, setQuery] = useState('')
  const [institution, setInstitution] = useState<Pick<Institution, 'name' | 'id' | 'initials'> | null>(
    resume
      ? {
          id: resume.institutionId,
          name: resume.institutionName,
          initials: (resume.institutionName.includes(' ')
            ? resume.institutionName.split(/\s+/).map((w) => w[0]).join('')
            : resume.institutionName
          )
            .slice(0, 2)
            .toUpperCase(),
        }
      : null,
  )
  const [agreed, setAgreed] = useState(false)
  const [connection, setConnection] = useState<Connection | null>(resume ?? null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** A step's own check: consent not given, or no account chosen. Cleared as soon as it's put right. */
  const [needs, setNeeds] = useState<'agree' | 'accounts' | null>(null)
  const agreeId = useId()
  const agreeBox = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    listInstitutions()
      .then((list) => !cancelled && setInstitutions(list))
      .catch((e: unknown) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
    }
  }, [])

  const filtered = useMemo(
    () => (institutions ?? []).filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase())),
    [institutions, query],
  )

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {step !== 'done' && (
        <ol className="flex shrink-0 gap-1 border-b border-border-light px-5 py-2.5 text-xs" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === stepIndex ? 'step' : undefined}
              className={`flex items-center gap-1.5 font-semibold ${i <= stepIndex ? 'text-accent-text' : 'text-foreground-muted'}`}
            >
              <span
                className={`inline-flex size-5 items-center justify-center rounded-full text-[11px] ${
                  i < stepIndex ? 'bg-accent text-on-accent' : i === stepIndex ? 'bg-accent-bg' : 'bg-surface'
                }`}
              >
                {i < stepIndex ? <Icon name="check" className="size-3" /> : i + 1}
              </span>
              {s.label}
              {i < STEPS.length - 1 && <span className="mx-1 text-foreground-muted" aria-hidden="true">›</span>}
            </li>
          ))}
        </ol>
      )}

      <DialogBody>
        <FormAlert message={error} />

        {step === 'choose' && (
          <div>
            <label className="relative block">
              <span className="sr-only">Find your bank</span>
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-muted" />
              <input
                data-autofocus
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                maxLength={60}
                className="field-input pl-9"
                placeholder="Find your bank"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {!institutions && !error ? (
              <p className="mt-4 text-sm text-foreground-secondary">Loading banks…</p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {filtered.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setInstitution(i)
                        setStep('consent')
                      }}
                      className="flex w-full items-center gap-2.5 rounded-control border border-border-light p-2.5 text-left text-sm font-semibold text-ink hover:border-accent hover:bg-accent-bg"
                    >
                      <BankBadge initials={i.initials} className="size-9 text-xs" />
                      <span className="truncate">{i.name}</span>
                    </button>
                  </li>
                ))}
                {institutions && filtered.length === 0 && (
                  <li className="col-span-full text-sm text-foreground-secondary">No bank matches “{query}”.</li>
                )}
              </ul>
            )}
          </div>
        )}

        {step === 'consent' && institution && (
          <div>
            <div className="flex items-center gap-3">
              <BankBadge initials={institution.initials} />
              <div>
                <p className="font-display text-lg font-bold text-ink">Connect {institution.name}</p>
                <p className="text-sm text-foreground-secondary">ORORA is asking for read-only access.</p>
              </div>
            </div>
            <h3 className="mt-4 text-sm font-semibold text-ink">You’ll share</h3>
            <ul className="mt-1.5 flex flex-col gap-1.5 text-sm text-foreground-secondary">
              {CONSENT_SCOPES.map((scope) => (
                <li key={scope} className="flex gap-2">
                  <Icon name="check" className="mt-0.5 size-4 shrink-0 text-success-text" />
                  {scope}
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-semibold text-ink">ORORA can’t</h3>
            <ul className="mt-1.5 flex flex-col gap-1.5 text-sm text-foreground-secondary">
              {['Move money, make payments or change anything at your bank', 'See your banking password or PIN'].map((x) => (
                <li key={x} className="flex gap-2">
                  <Icon name="close" className="mt-0.5 size-4 shrink-0 text-danger-text" />
                  {x}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-control bg-surface p-3 text-xs text-foreground-secondary">
              {institution.id === ORORA_INSTITUTION.id
                ? 'It’s your own bank, so access never needs renewing.'
                : `Access lasts ${CONSENT_DAYS} days, then we’ll ask you to renew it.`}{' '}
              You can remove the bank at any time from Accounts. Imported transactions are encrypted on this device like the rest
              of your data.
            </p>
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-ink">
              <input
                ref={agreeBox}
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked)
                  if (e.target.checked) setNeeds(null)
                }}
                aria-invalid={needs === 'agree' ? true : undefined}
                aria-describedby={needs === 'agree' ? agreeId : undefined}
                className="mt-0.5 size-4 accent-[var(--color-accent)]"
              />
              I agree to share this information with ORORA
            </label>
            {needs === 'agree' && (
              <p id={agreeId} className="mt-1.5 pl-6.5 text-sm font-medium text-danger-text">
                Tick the box to agree, so ORORA can ask {institution.name} for access.
              </p>
            )}
          </div>
        )}

        {step === 'approve' && institution && (
          <div>
            <div className="rounded-card border-2 border-dashed border-border-control p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <BankBadge initials={institution.initials} className="size-9 text-xs" />
                  <p className="font-semibold text-ink">{institution.name} · approve access</p>
                </div>
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning-text">Simulation</span>
              </div>
              <p className="mt-3 text-sm text-foreground-secondary">
                In a live connection, you’d now approve this request in the {institution.name} app or on its website. You sign in
                there, never here: ORORA doesn’t see your banking password.
              </p>
              <p className="mt-3 text-sm text-ink">
                <span className="font-semibold">ORORA</span> wants read-only access to your accounts
                {institution.id === ORORA_INSTITUTION.id ? '.' : ` for ${CONSENT_DAYS} days.`}
              </p>
            </div>
          </div>
        )}

        {step === 'accounts' && connection && (
          <AccountChoices
            accounts={connection.available}
            selected={selected}
            onChange={(next) => {
              setSelected(next)
              if (next.size) setNeeds(null)
            }}
            error={needs === 'accounts' ? 'Choose at least one account to bring in.' : undefined}
          >
            {connection.institutionName} offered these accounts. Choose the ones to bring into ORORA.
          </AccountChoices>
        )}

        {step === 'done' && connection && (
          <div className="flex flex-col items-center py-4 text-center">
            <Illustration name="padlock" className="w-24" />
            <p className="mt-2 font-display text-lg font-bold text-ink">{connection.institutionName} is connected</p>
            <p className="mt-1 max-w-sm text-sm text-foreground-secondary">
              We’re fetching 12 months of transactions and encrypting them on this device. They’ll show up across your dashboard
              in a moment.
            </p>
          </div>
        )}
      </DialogBody>

      <DialogFooter>
        {step === 'choose' && (
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            Cancel
          </button>
        )}
        {step === 'consent' && (
          <>
            <button
              type="button"
              onClick={() => {
                setStep('choose')
                setNeeds(null)
              }}
              className="btn btn-ghost px-4"
            >
              Back
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                // Said beside the box rather than a button that silently won't press.
                if (!agreed) {
                  setNeeds('agree')
                  agreeBox.current?.focus()
                  return
                }
                void run(async () => {
                  if (!institution) return
                  setConnection(await startConnection(institution.id))
                  setStep('approve')
                })
              }}
              className="btn btn-primary px-5"
            >
              {busy ? 'Contacting bank…' : `Continue to ${institution?.name ?? 'bank'}`}
            </button>
          </>
        )}
        {step === 'approve' && (
          <>
            <button type="button" onClick={onClose} disabled={busy} className="btn btn-ghost px-4">
              Decline
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!connection) return
                  const approved = await approveConnection(connection.id)
                  setConnection(approved)
                  setSelected(new Set(approved.available.map((a) => a.id)))
                  setStep('accounts')
                })
              }
              className="btn btn-primary px-5"
            >
              {busy ? 'Waiting for the bank…' : 'Approve read-only access'}
            </button>
          </>
        )}
        {step === 'accounts' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (selected.size === 0) return setNeeds('accounts')
              void run(async () => {
                if (!connection) return
                const linked = await linkAccounts(connection.id, [...selected])
                setConnection(linked)
                onConnected(linked)
                track('bank_connection_completed')
                setStep('done')
              })
            }}
            className="btn btn-primary px-5"
          >
            {busy ? 'Linking…' : selected.size === 0 ? 'Link accounts' : `Link ${selected.size} ${selected.size === 1 ? 'account' : 'accounts'}`}
          </button>
        )}
        {step === 'done' && (
          <button type="button" onClick={onClose} className="btn btn-primary px-5">
            Done
          </button>
        )}
      </DialogFooter>
    </div>
  )
}
