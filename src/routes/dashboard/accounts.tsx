import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { BankBadge, ConnectBankDialog } from '~/components/banking/ConnectBankDialog'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { EmptyState } from '~/components/dashboard/parts'
import { Icon } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { listConnections, removeConnection, renewConnection } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import { formatDayYear, formatRange, formatRelativeTime } from '~/lib/dates'
import { formatCount, formatMoneyWhole } from '~/lib/money'
import type { Account, Statement } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/accounts')({
  head: () => ({ meta: [{ title: 'Accounts · ORORA' }] }),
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

function AccountsPage() {
  const d = useDashboard()
  const { sync, removeStatement } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const wide = useMediaQuery('(min-width: 1024px)')
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connect, setConnect] = useState<{ resume?: Connection } | null>(null)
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

  /** After any change at a bank, re-sync so its transactions are added or removed. */
  async function afterChange(message: string) {
    await refresh()
    sync()
    notify({ message })
  }

  const ororaAccounts = d.accounts.filter((a) => a.origin === 'orora')
  const active = (connections ?? []).filter((c) => c.status !== 'revoked')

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
          { id: 'statements', label: `Statements (${d.statements.length})` },
        ]}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 border-t border-border-light lg:grid-cols-2 lg:divide-x lg:divide-border-light">
        <section
          {...tabPanel('accounts', 'banks', !wide)}
          aria-labelledby="banks-title"
          className={`min-h-0 flex-col ${panel === 'banks' ? 'flex' : 'hidden lg:flex'}`}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-2 sm:px-7 lg:px-10 lg:pt-7">
            <div>
              <h2 id="banks-title" className="font-display text-xl font-bold text-ink">
                Banks
              </h2>
              <p className="text-sm text-foreground-secondary">Read-only access. Disconnect any time.</p>
            </div>
            <button type="button" onClick={() => setConnect({})} className="btn btn-primary px-3 text-sm">
              <Icon name="link" className="size-4" />
              Connect a bank
            </button>
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            <ul className="divide-y divide-border-light">
              <li className="py-4">
                <div className="flex items-center gap-3">
                  <BankBadge initials="OR" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">ORORA Bank</p>
                    <p className="text-xs text-foreground-muted">Your main bank · always in sync</p>
                  </div>
                  <StatusChip tone="good" label="Primary" />
                </div>
                <AccountList accounts={ororaAccounts} />
              </li>

              {loadError && (
                <li className="py-4 text-sm text-danger-text">
                  {loadError}{' '}
                  <button type="button" onClick={() => void refresh()} className="font-semibold underline">
                    Try again
                  </button>
                </li>
              )}
              {connections === null && !loadError && <li className="py-4 text-sm text-foreground-secondary">Loading your banks…</li>}

              {active.map((c) => (
                <ConnectionItem
                  key={c.id}
                  connection={c}
                  onResume={() => setConnect({ resume: c })}
                  onRenew={async () => {
                    await renewConnection(c.id)
                    await afterChange(`${c.institutionName} access renewed for 90 days`)
                  }}
                  onDisconnect={async () => {
                    await removeConnection(c.id)
                    await afterChange(`${c.institutionName} disconnected. Its transactions are being removed.`)
                  }}
                />
              ))}
            </ul>
            {connections !== null && active.length === 0 && (
              <EmptyState
                illustration="key"
                title="Bring your other banks in"
                action={
                  <button type="button" onClick={() => setConnect({})} className="btn btn-secondary px-4 text-sm">
                    Connect a bank
                  </button>
                }
              >
                See spending from every account in one place. ORORA only ever gets read-only access.
              </EmptyState>
            )}
          </div>
        </section>

        <section
          {...tabPanel('accounts', 'statements', !wide)}
          aria-labelledby="statements-title"
          className={`min-h-0 flex-col ${panel === 'statements' ? 'flex' : 'hidden lg:flex'}`}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-2 sm:px-7 lg:px-10 lg:pt-7">
            <div>
              <h2 id="statements-title" className="font-display text-xl font-bold text-ink">
                Statements
              </h2>
              <p className="text-sm text-foreground-secondary">For banks you’d rather not connect.</p>
            </div>
            <button type="button" onClick={() => setUploading(true)} className="btn btn-primary px-3 text-sm">
              <Icon name="upload" className="size-4" />
              Upload a statement
            </button>
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {d.statements.length === 0 ? (
              <EmptyState
                illustration="receipt"
                title="No statements yet"
                action={
                  <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-4 text-sm">
                    Upload a statement
                  </button>
                }
              >
                Download a CSV, OFX or PDF statement from any bank and import it. You check every row first.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border-light">
                {d.statements.map((s) => (
                  <StatementItem
                    key={s.id}
                    statement={s}
                    onRemove={async () => {
                      const ok = await safely(() => removeStatement(s.id), `Couldn’t remove ${s.fileName}. Please try again.`)
                      if (ok) notify({ message: `Removed ${s.fileName} and its ${formatCount(s.imported)} transactions` })
                    }}
                  />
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
      <StatementDialog open={uploading} dashboard={d} onClose={() => setUploading(false)} />
    </div>
  )
}

function StatusChip({ tone, label }: { tone: 'good' | 'warn' | 'bad' | 'neutral'; label: string }) {
  const style = {
    good: 'bg-success-soft text-success-text',
    warn: 'bg-warning-soft text-warning-text',
    bad: 'bg-danger-soft text-danger-text',
    neutral: 'bg-surface text-foreground-secondary',
  }[tone]
  const icon = { good: 'check', warn: 'alert', bad: 'alert', neutral: 'info' } as const
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${style}`}>
      <Icon name={icon[tone]} className="size-3" />
      {label}
    </span>
  )
}

function AccountList({ accounts }: { accounts: Account[] }) {
  if (!accounts.length) return null
  return (
    <ul className="mt-3 ml-[3.25rem] flex flex-col gap-1.5">
      {accounts.map((a) => (
        <li key={a.id} className="flex items-baseline justify-between gap-3 text-sm">
          {/* Phones put the account type and number under the name instead of cutting both off. */}
          <span className="min-w-0 text-foreground sm:truncate">
            <span className="block truncate sm:inline">{a.name}</span>{' '}
            <span className="block truncate text-xs text-foreground-muted sm:inline sm:text-sm">
              <span className="hidden sm:inline">· </span>
              {KIND_LABELS[a.kind]} ·· {a.mask}
            </span>
          </span>
          {a.balance !== null && (
            <span className={`num shrink-0 font-semibold ${a.balance < 0 ? 'text-danger-text' : 'text-ink'}`}>
              {formatMoneyWhole(a.balance)}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function ConnectionItem({
  connection: c,
  onResume,
  onRenew,
  onDisconnect,
}: {
  connection: Connection
  onResume: () => void
  onRenew: () => Promise<void>
  onDisconnect: () => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const daysLeft = Math.ceil((Date.parse(c.consentExpiresAt) - Date.now()) / DAY_MS)
  const linked = c.available.filter((a) => c.linkedAccountIds.includes(a.id))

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

  const status =
    c.status === 'pending' || linked.length === 0
      ? { tone: 'neutral' as const, label: 'Not finished' }
      : c.status === 'expired'
        ? { tone: 'bad' as const, label: 'Access expired' }
        : daysLeft <= 14
          ? { tone: 'warn' as const, label: `Renew in ${daysLeft} days` }
          : { tone: 'good' as const, label: 'Connected' }

  return (
    <li className="py-4">
      <div className="flex items-center gap-3">
        <BankBadge initials={initialsOf(c.institutionName)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{c.institutionName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {c.lastSyncedAt ? `Synced ${formatRelativeTime(c.lastSyncedAt)}` : 'Not synced yet'} · access until{' '}
            {formatDayYear(c.consentExpiresAt.slice(0, 10))}
          </p>
        </div>
        <StatusChip tone={status.tone} label={status.label} />
      </div>
      <AccountList accounts={linked} />
      {error && <p className="mt-2 ml-[3.25rem] text-xs text-danger-text">{error}</p>}
      <div className="mt-3 ml-[3.25rem] flex flex-wrap gap-2">
        {confirming ? (
          <div className="flex w-full flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger-text">
            <span className="mr-auto font-semibold">Disconnect {c.institutionName}? Its transactions leave ORORA.</span>
            <button type="button" disabled={busy} onClick={() => void act(onDisconnect)} className="btn btn-danger min-h-8 px-3 text-xs">
              {busy ? 'Disconnecting…' : 'Disconnect'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
              Keep
            </button>
          </div>
        ) : (
          <>
            {(c.status === 'pending' || linked.length === 0) && (
              <button type="button" onClick={onResume} className="btn btn-secondary min-h-8 px-3 text-xs">
                Finish connecting
              </button>
            )}
            {c.status !== 'pending' && linked.length > 0 && (status.tone === 'bad' || status.tone === 'warn') && (
              <button type="button" disabled={busy} onClick={() => void act(onRenew)} className="btn btn-secondary min-h-8 px-3 text-xs">
                <Icon name="refresh" className="size-3.5" />
                {busy ? 'Renewing…' : 'Renew access'}
              </button>
            )}
            <button type="button" onClick={() => setConfirming(true)} className="btn btn-ghost min-h-8 px-3 text-xs">
              Disconnect
            </button>
          </>
        )}
      </div>
    </li>
  )
}

function StatementItem({ statement: s, onRemove }: { statement: Statement; onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-surface text-foreground-secondary">
          <Icon name="file" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{s.fileName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {s.account.name} ·· {s.account.mask} · {formatRange({ from: s.from, to: s.to })}
          </p>
          <p className="text-xs text-foreground-secondary">
            {formatCount(s.imported)} transactions · {s.format.toUpperCase()} · uploaded {formatRelativeTime(s.uploadedAt)}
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
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger-text">
          <span className="mr-auto font-semibold">Remove this statement and its {formatCount(s.imported)} transactions?</span>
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
          <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
            Keep
          </button>
        </div>
      )}
    </li>
  )
}
