import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { z } from 'zod'
import { ChooseAccountsDialog, GoalWarnings, goalsFollowing, removeBankMessage } from '~/components/banking/ChooseAccountsDialog'
import { BankBadge, ConnectBankDialog } from '~/components/banking/ConnectBankDialog'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { EmptyState } from '~/components/dashboard/parts'
import { Icon } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useCompact } from '~/hooks/useMediaQuery'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { listConnections, removeConnection, renewConnection } from '~/lib/banking/client'
import { isOrora, type Connection } from '~/lib/banking/schema'
import { formatDayYear, formatRange, formatRelativeTime } from '~/lib/dates'
import { formatCount, formatMoney } from '~/lib/money'
import type { RemovedStatement } from '~/lib/spending/removal'
import type { Account, Goal, HiddenTransaction, Statement } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/accounts')({
  head: () => ({ meta: [{ title: 'Accounts · ORORA' }] }),
  // ?account=<id> comes from a transaction's details ("Manage ORORA Bank accounts"): it opens that
  // account's bank to choose its accounts, with this one already unticked.
  // ?connect=1 (the overview's "Connect a bank") opens Connect a bank straight away.
  validateSearch: z.object({
    account: z.string().max(64).optional().catch(undefined),
    connect: z.literal(1).optional().catch(undefined),
  }),
  component: AccountsPage,
})

const KIND_LABELS = { cheque: 'Everyday', credit: 'Credit card', savings: 'Savings' } as const
const DAY_MS = 86_400_000

/** "Standard Bank" → SB, "Capitec" → CA. */
const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? words.map((w) => w[0]).join('') : name).slice(0, 2).toUpperCase()
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')
const accountsWord = (n: number) => `${n} ${n === 1 ? 'account' : 'accounts'}`
const transactionsWord = (n: number) => `${formatCount(n)} ${n === 1 ? 'transaction' : 'transactions'}`

function AccountsPage() {
  const d = useDashboard()
  const { sync, removeStatement, importStatement, unhideTransactions, forgetHiddenAccounts } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const wide = !useCompact()
  const { account: deepAccount, connect: connectNow } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connect, setConnect] = useState<{ resume?: Connection } | null>(null)
  const [choosing, setChoosing] = useState<{ connection: Connection; off?: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [panel, setPanel] = useState<'banks' | 'statements'>('banks')

  const refresh = useCallback(async () => {
    try {
      setConnections(await listConnections())
      setLoadError(null)
    } catch (e) {
      setLoadError(errorText(e))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // From a transaction's details: open its bank's accounts with that account unticked, then tidy the address.
  useEffect(() => {
    if (!deepAccount || connections === null) return
    const owner = connections.find((c) => c.linkedAccountIds.length > 0 && c.available.some((a) => a.id === deepAccount))
    if (owner) {
      setPanel('banks')
      setChoosing({ connection: owner, off: deepAccount })
    }
    void navigate({ search: (prev) => ({ ...prev, account: undefined }), replace: true })
  }, [deepAccount, connections, navigate])

  // From "Connect a bank" elsewhere: open the dialog on the Banks panel, then tidy the address
  // (so Back or a refresh doesn't open it again).
  useEffect(() => {
    if (!connectNow) return
    setPanel('banks')
    setConnect({})
    void navigate({ search: (prev) => ({ ...prev, connect: undefined }), replace: true })
  }, [connectNow, navigate])

  /** After any change at a bank, re-sync so its transactions are added or removed. */
  async function afterChange(message: string) {
    await refresh()
    sync()
    notify({ message })
  }

  /**
   * Accounts that stopped syncing take their removed-transaction list with them,
   * so connecting them again brings everything back fresh. A failure here only
   * means those stay hidden after a reconnect, where "Bring back" still works.
   */
  async function forgetRemovals(accountIds: string[]) {
    if (!d.hidden.some((h) => accountIds.includes(h.accountId))) return
    await forgetHiddenAccounts(accountIds).catch((error: unknown) => console.warn('[accounts] couldn’t forget removed transactions', error))
  }

  async function removeBank(c: Connection) {
    await removeConnection(c.id)
    await forgetRemovals(c.available.map((a) => a.id))
    await afterChange(`${c.institutionName} removed. Its transactions are leaving ORORA.`)
  }

  async function bringBack(ids: string[]) {
    const ok = await safely(() => unhideTransactions(ids), 'Couldn’t bring those back. Please try again.')
    if (ok) notify({ message: `${ids.length === 1 ? '1 transaction is' : `${formatCount(ids.length)} transactions are`} back in ORORA` })
  }

  async function removeWholeStatement(s: Statement) {
    let removed: RemovedStatement | null = null
    const ok = await safely(async () => {
      removed = await removeStatement(s.id)
    }, `Couldn’t remove ${s.fileName}. Please try again.`)
    if (!ok) return
    const undo = removed as RemovedStatement | null
    notify({
      message: `Removed ${s.fileName} and its ${transactionsWord(undo?.rows.length ?? s.imported)}`,
      action: undo ? { label: 'Undo', onClick: () => void safely(() => importStatement(undo.statement, undo.rows)) } : undefined,
    })
  }

  const active = (connections ?? []).filter((c) => c.status !== 'revoked')
  // No bank at all is a perfectly good way to use ORORA: say so, with one way to add one.
  const noBanks = connections !== null && !loadError && active.length === 0
  const goals = d.goals.map((g) => g.goal)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabList
        idPrefix="accounts"
        label="Banks or statements"
        className="mx-5 mb-3 shrink-0 sm:mx-7 lg:hidden"
        value={panel}
        onChange={setPanel}
        tabs={[
          { id: 'banks', label: 'Banks' },
          { id: 'statements', label: d.statements.length ? `Statements (${d.statements.length})` : 'Statements' },
        ]}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 border-t border-border-light lg:grid-cols-2 lg:divide-x lg:divide-border-light">
        <section
          {...tabPanel('accounts', 'banks', !wide)}
          aria-labelledby="banks-title"
          className={`min-h-0 flex-col ${panel === 'banks' ? 'flex' : 'hidden lg:flex'}`}
        >
          {/* Phones name the panel in the tab above it, so the heading is for screen readers there. */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-4 pb-2 sm:px-7 lg:items-start lg:px-10 lg:pt-7">
            <div>
              <h2 id="banks-title" className="font-display text-xl font-medium text-ink max-lg:sr-only">
                Banks
              </h2>
              <p className="text-sm text-foreground-secondary">Read-only access. Remove any time.</p>
            </div>
            {!noBanks && (
              <button type="button" onClick={() => setConnect({})} className="btn btn-primary px-3 text-sm">
                <Icon name="link" className="size-4" />
                Connect a bank
              </button>
            )}
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {loadError && (
              <p className="py-4 text-sm text-danger-text">
                {loadError}{' '}
                <button type="button" onClick={() => void refresh()} className="inline-action font-medium underline">
                  Try again
                </button>
              </p>
            )}
            {connections === null && !loadError && <p className="py-4 text-sm text-foreground-secondary">Loading your banks…</p>}

            {active.length > 0 && (
              <ul className="divide-y divide-border-light">
                {active.map((c) => (
                  <ConnectionItem
                    key={c.id}
                    connection={c}
                    goals={goals}
                    hidden={d.hidden}
                    onResume={() => setConnect({ resume: c })}
                    onRenew={async () => {
                      await renewConnection(c.id)
                      await afterChange(`${c.institutionName} access renewed for 90 days`)
                    }}
                    onChoose={() => setChoosing({ connection: c })}
                    onRemove={() => removeBank(c)}
                    onBringBack={bringBack}
                  />
                ))}
              </ul>
            )}
            {noBanks && (
              <EmptyState
                illustration="key"
                title="No banks connected"
                action={
                  <button type="button" onClick={() => setConnect({})} className="btn btn-primary px-4 text-sm">
                    <Icon name="link" className="size-4" />
                    Connect a bank
                  </button>
                }
              >
                ORORA works without one: add transactions yourself or upload a statement.
              </EmptyState>
            )}
          </div>
        </section>

        <section
          {...tabPanel('accounts', 'statements', !wide)}
          aria-labelledby="statements-title"
          className={`min-h-0 flex-col ${panel === 'statements' ? 'flex' : 'hidden lg:flex'}`}
        >
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-4 pb-2 sm:px-7 lg:items-start lg:px-10 lg:pt-7">
            <div>
              <h2 id="statements-title" className="font-display text-xl font-medium text-ink max-lg:sr-only">
                Statements
              </h2>
              <p className="text-sm text-foreground-secondary">For banks you’d rather not connect.</p>
            </div>
            {d.statements.length > 0 && (
              <button type="button" onClick={() => setUploading(true)} className="btn btn-primary px-3 text-sm">
                <Icon name="upload" className="size-4" />
                Upload a statement
              </button>
            )}
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {d.statements.length === 0 ? (
              <EmptyState
                illustration="receipt"
                title="No statements yet"
                action={
                  <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-4 text-sm">
                    <Icon name="upload" className="size-4" />
                    Upload a statement
                  </button>
                }
              >
                Download a CSV, OFX or PDF statement from any bank and import it. You check every row first.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border-light">
                {d.statements.map((s) => (
                  <StatementItem key={s.id} statement={s} onRemove={() => removeWholeStatement(s)} />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <ConnectBankDialog
        open={connect !== null}
        resume={connect?.resume}
        onClose={() => {
          setConnect(null)
          void refresh()
        }}
        onConnected={(c) => {
          void afterChange(`${c.institutionName} connected. Importing transactions…`)
        }}
      />
      <ChooseAccountsDialog
        open={choosing !== null}
        connection={choosing?.connection ?? null}
        initiallyOff={choosing?.off}
        goals={goals}
        onClose={() => setChoosing(null)}
        onSaved={(updated, turnedOff) => {
          void (async () => {
            await forgetRemovals(turnedOff)
            const n = updated.linkedAccountIds.length
            await afterChange(
              `${updated.institutionName} now syncs ${accountsWord(n)}.${turnedOff.length ? ' The others are leaving ORORA.' : ''}`,
            )
          })()
        }}
        onRemoveBank={async () => {
          const c = choosing?.connection
          if (!c) return
          await removeBank(c)
          setChoosing(null)
        }}
      />
      <StatementDialog open={uploading} dashboard={d} onClose={() => setUploading(false)} />
    </div>
  )
}

/** Only states that need the customer's attention get a word; a connected bank needs none. */
function StatusNote({ tone, label }: { tone: 'warn' | 'bad' | 'neutral'; label: string }) {
  const style = { warn: 'text-warning-text', bad: 'text-danger-text', neutral: 'text-foreground-secondary' }[tone]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs ${style}`}>
      <Icon name={tone === 'neutral' ? 'info' : 'alert'} className="size-3.5" />
      {label}
    </span>
  )
}

function AccountList({
  accounts,
  hidden,
  onBringBack,
}: {
  accounts: Account[]
  hidden: HiddenTransaction[]
  onBringBack: (ids: string[]) => Promise<void>
}) {
  if (!accounts.length) return null
  return (
    <ul className="mt-3 ml-[3.25rem] flex flex-col gap-2">
      {accounts.map((a) => {
        const removed = hidden.filter((h) => h.accountId === a.id)
        return (
          <li key={a.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {/* Phones put the account type and number under the name instead of cutting both off. */}
              <span className="min-w-0 text-foreground sm:truncate">
                <span className="block truncate sm:inline">{a.name}</span>{' '}
                <span className="block truncate text-xs text-foreground-muted sm:inline sm:text-sm">
                  <span className="hidden sm:inline">· </span>
                  {KIND_LABELS[a.kind]} ·· {a.mask}
                </span>
              </span>
              {a.balance !== null && (
                // A balance, so to the cent like the bank shows it (lib/money).
                <span className={`num shrink-0 ${a.balance < 0 ? 'text-danger-text' : 'text-ink'}`}>{formatMoney(a.balance)}</span>
              )}
            </div>
            {removed.length > 0 && (
              <p className="text-xs text-foreground-muted">
                {formatCount(removed.length)} removed ·{' '}
                <button
                  type="button"
                  onClick={() => void onBringBack(removed.map((h) => h.id))}
                  className="inline-action text-accent-text underline-offset-2 hover:underline"
                  aria-label={`Bring back ${transactionsWord(removed.length)} removed from ${a.name}`}
                >
                  Bring back
                </button>
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function ConnectionItem({
  connection: c,
  goals,
  hidden,
  onResume,
  onRenew,
  onChoose,
  onRemove,
  onBringBack,
}: {
  connection: Connection
  goals: Goal[]
  hidden: HiddenTransaction[]
  onResume: () => void
  onRenew: () => Promise<void>
  onChoose: () => void
  onRemove: () => Promise<void>
  onBringBack: (ids: string[]) => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const removeRef = useRef<HTMLButtonElement>(null)
  const daysLeft = Math.ceil((Date.parse(c.consentExpiresAt) - Date.now()) / DAY_MS)
  const linked = c.available.filter((a) => c.linkedAccountIds.includes(a.id))
  const own = isOrora(c)
  const unfinished = c.status === 'pending' || linked.length === 0

  async function act(task: () => Promise<void>) {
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

  const status = unfinished
    ? { tone: 'neutral' as const, label: 'Not finished' }
    : c.status === 'expired'
      ? { tone: 'bad' as const, label: 'Access expired' }
      : !own && daysLeft <= 14
        ? { tone: 'warn' as const, label: `Renew in ${daysLeft} days` }
        : null

  return (
    <li className="py-4">
      <div className="flex items-center gap-3">
        <BankBadge initials={own ? 'OR' : initialsOf(c.institutionName)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{c.institutionName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {own ? (
              'Your ORORA accounts · always in sync'
            ) : (
              <>
                {c.lastSyncedAt ? `Synced ${formatRelativeTime(c.lastSyncedAt)}` : 'Not synced yet'} · access until{' '}
                {formatDayYear(c.consentExpiresAt.slice(0, 10))}
              </>
            )}
          </p>
        </div>
        {status && <StatusNote tone={status.tone} label={status.label} />}
      </div>
      <AccountList accounts={linked} hidden={hidden} onBringBack={onBringBack} />
      {error && <p className="mt-2 ml-[3.25rem] text-xs text-danger-text">{error}</p>}
      <div className="mt-3 ml-[3.25rem] flex flex-wrap gap-2">
        {confirming ? (
          <ConfirmRemoveBank
            bank={c.institutionName}
            goals={goalsFollowing(goals, linked.map((a) => a.id))}
            accounts={linked}
            busy={busy}
            onRemove={() => void act(onRemove)}
            onKeep={() => {
              setConfirming(false)
              requestAnimationFrame(() => removeRef.current?.focus())
            }}
          />
        ) : (
          <>
            {unfinished && (
              <button type="button" onClick={onResume} className="btn btn-secondary min-h-8 px-3 text-xs">
                Finish connecting
              </button>
            )}
            {!own && !unfinished && status && status.tone !== 'neutral' && (
              <button type="button" disabled={busy} onClick={() => void act(onRenew)} className="btn btn-secondary min-h-8 px-3 text-xs">
                <Icon name="refresh" className="size-3.5" />
                {busy ? 'Renewing…' : 'Renew access'}
              </button>
            )}
            {!unfinished && c.available.length > 1 && (
              <button type="button" onClick={onChoose} className="btn btn-ghost min-h-8 px-3 text-xs">
                Choose accounts
              </button>
            )}
            <button ref={removeRef} type="button" onClick={() => setConfirming(true)} className="btn btn-ghost min-h-8 px-3 text-xs">
              Remove
            </button>
          </>
        )}
      </div>
    </li>
  )
}

/** Calm, in place: what removing the bank means, any goal it affects, then [Remove] [Keep] (focus on Keep). */
function ConfirmRemoveBank({
  bank,
  goals,
  accounts,
  busy,
  onRemove,
  onKeep,
}: {
  bank: string
  goals: Goal[]
  accounts: Account[]
  busy: boolean
  onRemove: () => void
  onKeep: () => void
}) {
  const messageId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => keepRef.current?.focus(), [])
  return (
    <div role="group" aria-labelledby={messageId} className="w-full rounded-control bg-surface px-4 py-3">
      <p id={messageId} className="text-sm text-ink">
        {removeBankMessage(bank)}
      </p>
      <GoalWarnings goals={goals} accounts={accounts} />
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onRemove} className="btn btn-danger min-h-8 px-3 text-xs">
          {busy ? 'Removing…' : `Remove ${bank}`}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost min-h-8 px-3 text-xs">
          Keep
        </button>
      </div>
    </div>
  )
}

function StatementItem({ statement: s, onRemove }: { statement: Statement; onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const messageId = useId()
  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-surface text-foreground-secondary">
          <Icon name="file" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{s.fileName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {s.account.name} ·· {s.account.mask} · {formatRange({ from: s.from, to: s.to })}
          </p>
          <p className="text-xs text-foreground-secondary">
            {transactionsWord(s.imported)} · {s.format.toUpperCase()} · uploaded {formatRelativeTime(s.uploadedAt)}
          </p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="btn btn-ghost size-8 min-h-8 p-0"
            aria-label={`Remove ${s.fileName}`}
          >
            <Icon name="trash" className="size-4" />
          </button>
        )}
      </div>
      {confirming && (
        <div role="group" aria-labelledby={messageId} className="mt-2 rounded-control bg-surface px-4 py-3">
          <p id={messageId} className="text-sm text-ink">
            Remove this statement and its {transactionsWord(s.imported)}? Your budgets and goals will update.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void onRemove().finally(() => setBusy(false))
              }}
              className="btn btn-danger min-h-8 px-3 text-xs"
            >
              {busy ? 'Removing…' : 'Remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs" autoFocus>
              Keep
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
