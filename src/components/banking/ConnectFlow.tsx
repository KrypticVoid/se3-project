import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { IdentityCheck } from '~/components/identity/IdentityCheck'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { useAuth } from '~/hooks/useAuth'
import { track } from '~/lib/analytics'
import { ApiError } from '~/lib/api'
import { approveConnection, linkAccounts, listInstitutions, startConnection } from '~/lib/banking/client'
import { CONSENT_DAYS, CONSENT_SCOPES, ORORA_INSTITUTION, type Connection, type Institution } from '~/lib/banking/schema'
import { errorText } from '~/lib/error-text'
import { getIdentity } from '~/lib/identity/client'
import * as messages from '~/paraglide/messages.js'
import { AccountChoices } from './AccountChoices'
import { BankBadge } from './BankBadge'

type Step = 'identity' | 'choose' | 'consent' | 'approve' | 'accounts' | 'done'
const IDENTITY_STEP: { id: Step; label: () => string } = { id: 'identity', label: messages.banking_connect_step_identity }
const STEPS: { id: Step; label: () => string }[] = [
  { id: 'choose', label: messages.banking_connect_step_bank },
  { id: 'consent', label: messages.banking_connect_step_consent },
  { id: 'approve', label: messages.banking_connect_step_approve },
  { id: 'accounts', label: messages.banking_connect_step_accounts },
]
const CANT = [messages.banking_connect_cant_move_money, messages.banking_connect_cant_see_password]

/** Confirm who you are if the bank hasn't yet, pick a bank, agree to read-only access, approve it "at the bank" (simulated), then choose accounts. */
export function ConnectFlow({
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
            ? resume.institutionName.split(/\s+/).map((word) => word[0]).join('')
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
  // A step's own check, cleared as soon as it's put right.
  const [needs, setNeeds] = useState<'agree' | 'accounts' | null>(null)
  const agreeId = useId()
  const agreeBox = useRef<HTMLInputElement>(null)
  const auth = useAuth()
  // Null until the bank says whether it has checked who this is; a resumed link was already allowed.
  const [identityNeeded, setIdentityNeeded] = useState<boolean | null>(resume ? false : null)

  useEffect(() => {
    let cancelled = false
    listInstitutions()
      .then((list) => !cancelled && setInstitutions(list))
      .catch((failure: unknown) => !cancelled && setError(errorText(failure)))
    if (!resume)
      getIdentity()
        .then((identity) => {
          if (cancelled) return
          const needed = identity?.status === 'none'
          setIdentityNeeded(needed)
          if (needed) setStep('identity')
        })
        // If the bank can't say, linking will: it answers identity_required.
        .catch(() => !cancelled && setIdentityNeeded(false))
    return () => {
      cancelled = true
    }
  }, [resume])

  const filtered = useMemo(
    () => (institutions ?? []).filter((bank) => bank.name.toLowerCase().includes(query.trim().toLowerCase())),
    [institutions, query],
  )

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'identity_required') {
        setIdentityNeeded(true)
        setStep('identity')
        return
      }
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  const steps = identityNeeded ? [IDENTITY_STEP, ...STEPS] : STEPS
  const stepIndex = steps.findIndex((stepItem) => stepItem.id === step)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {step !== 'done' && (
        <ol className="flex shrink-0 gap-1 border-b border-border-light px-5 py-2.5 text-xs" aria-label={messages.banking_connect_steps_label()}>
          {steps.map((stepItem, i) => (
            <li
              key={stepItem.id}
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
              {stepItem.label()}
              {i < steps.length - 1 && <span className="mx-1 text-foreground-muted" aria-hidden="true">›</span>}
            </li>
          ))}
        </ol>
      )}

      <DialogBody>
        <FormAlert message={error} />

        {step === 'identity' && (
          <IdentityCheck
            fullName={auth.status === 'authenticated' ? auth.user.name : ''}
            onVerified={() => setStep('choose')}
            onCancel={onClose}
            cancelLabel={messages.common_cancel()}
            continueLabel={messages.banking_connect_identity_continue()}
          />
        )}

        {step === 'choose' && (
          <div>
            <label className="relative block">
              <span className="sr-only">{messages.banking_connect_search_label()}</span>
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-muted" />
              <input
                data-autofocus
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                maxLength={60}
                className="field-input pl-9"
                placeholder={messages.banking_connect_search_placeholder()}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {(!institutions || identityNeeded === null) && !error ? (
              <p className="mt-4 text-sm text-foreground-secondary">{messages.banking_connect_banks_loading()}</p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {filtered.map((bank) => (
                  <li key={bank.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setInstitution(bank)
                        setStep('consent')
                      }}
                      className="flex w-full items-center gap-2.5 rounded-control border border-border-light p-2.5 text-left text-sm font-semibold text-ink hover:border-accent hover:bg-accent-bg"
                    >
                      <BankBadge initials={bank.initials} className="size-9 text-xs" />
                      <span className="truncate">{bank.name}</span>
                    </button>
                  </li>
                ))}
                {institutions && filtered.length === 0 && (
                  <li className="col-span-full text-sm text-foreground-secondary">{messages.banking_connect_no_match({ query })}</li>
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
                <p className="font-display text-lg font-bold text-ink">{messages.banking_connect_consent_title({ bank: institution.name })}</p>
                <p className="text-sm text-foreground-secondary">{messages.banking_connect_consent_subtitle()}</p>
              </div>
            </div>
            <h3 className="mt-4 text-sm font-semibold text-ink">{messages.banking_connect_share_heading()}</h3>
            <ul className="mt-1.5 flex flex-col gap-1.5 text-sm text-foreground-secondary">
              {CONSENT_SCOPES.map((scope, i) => (
                <li key={i} className="flex gap-2">
                  <Icon name="check" className="mt-0.5 size-4 shrink-0 text-success-text" />
                  {scope()}
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-semibold text-ink">{messages.banking_connect_cant_heading()}</h3>
            <ul className="mt-1.5 flex flex-col gap-1.5 text-sm text-foreground-secondary">
              {CANT.map((limitation, i) => (
                <li key={i} className="flex gap-2">
                  <Icon name="close" className="mt-0.5 size-4 shrink-0 text-danger-text" />
                  {limitation()}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-control bg-surface p-3 text-xs text-foreground-secondary">
              {institution.id === ORORA_INSTITUTION.id ? messages.banking_connect_access_own() : messages.banking_connect_access_days({ days: CONSENT_DAYS })}{' '}
              {messages.banking_connect_access_note()}
            </p>
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-ink">
              <input
                ref={agreeBox}
                type="checkbox"
                checked={agreed}
                onChange={(event) => {
                  setAgreed(event.target.checked)
                  if (event.target.checked) setNeeds(null)
                }}
                aria-invalid={needs === 'agree' ? true : undefined}
                aria-describedby={needs === 'agree' ? agreeId : undefined}
                className="mt-0.5 size-4 accent-[var(--color-accent)]"
              />
              {messages.banking_connect_agree_label()}
            </label>
            {needs === 'agree' && (
              <p id={agreeId} className="mt-1.5 pl-6.5 text-sm font-medium text-danger-text">
                {messages.banking_connect_agree_error({ bank: institution.name })}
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
                  <p className="font-semibold text-ink">{messages.banking_connect_approve_title({ bank: institution.name })}</p>
                </div>
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning-text">{messages.banking_connect_simulation_badge()}</span>
              </div>
              <p className="mt-3 text-sm text-foreground-secondary">
                {messages.banking_connect_approve_body({ bank: institution.name })}
              </p>
              <p className="mt-3 text-sm text-ink">
                {institution.id === ORORA_INSTITUTION.id ? (
                  <ParaglideMessage
                    message={messages.banking_connect_approve_request_own}
                    markup={{ brand: ({ children }) => <span className="font-semibold">{children}</span> }}
                  />
                ) : (
                  <ParaglideMessage
                    message={messages.banking_connect_approve_request_days}
                    inputs={{ days: CONSENT_DAYS }}
                    markup={{ brand: ({ children }) => <span className="font-semibold">{children}</span> }}
                  />
                )}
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
            error={needs === 'accounts' ? messages.banking_connect_accounts_required() : undefined}
          >
            {messages.banking_connect_accounts_legend({ bank: connection.institutionName })}
          </AccountChoices>
        )}

        {step === 'done' && connection && (
          <div className="flex flex-col items-center py-4 text-center">
            <Illustration name="padlock" className="w-24" />
            <p className="mt-2 font-display text-lg font-bold text-ink">{messages.banking_connect_done_title({ bank: connection.institutionName })}</p>
            <p className="mt-1 max-w-sm text-sm text-foreground-secondary">
              {messages.banking_connect_done_body()}
            </p>
          </div>
        )}
      </DialogBody>

      {step !== 'identity' && (
        <DialogFooter>
          {step === 'choose' && (
            <button type="button" onClick={onClose} className="btn btn-ghost px-4">
              {messages.common_cancel()}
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
                {messages.common_back()}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  // Said beside the box, rather than a button that silently won't press.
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
                {busy ? messages.banking_connect_contacting() : institution ? messages.banking_connect_continue({ bank: institution.name }) : messages.banking_connect_continue_fallback()}
              </button>
            </>
          )}
          {step === 'approve' && (
            <>
              <button type="button" onClick={onClose} disabled={busy} className="btn btn-ghost px-4">
                {messages.banking_connect_decline()}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (!connection) return
                    const approved = await approveConnection(connection.id)
                    setConnection(approved)
                    setSelected(new Set(approved.available.map((account) => account.id)))
                    setStep('accounts')
                  })
                }
                className="btn btn-primary px-5"
              >
                {busy ? messages.banking_connect_waiting() : messages.banking_connect_approve_button()}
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
              {busy ? messages.banking_connect_linking() : selected.size === 0 ? messages.banking_connect_link_accounts() : messages.banking_connect_link_count({ count: selected.size })}
            </button>
          )}
          {step === 'done' && (
            <button type="button" onClick={onClose} className="btn btn-primary px-5">
              {messages.common_done()}
            </button>
          )}
        </DialogFooter>
      )}
    </div>
  )
}
