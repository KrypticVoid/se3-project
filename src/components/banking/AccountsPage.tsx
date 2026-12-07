import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { transactionsWord } from '~/components/transactions/transactions-word'
import { EmptyState } from '~/components/ui/EmptyState'
import { Icon } from '~/components/ui/Icon'
import { tabPanel } from '~/components/ui/tab-panel'
import { TabList } from '~/components/ui/TabList'
import { useCompact } from '~/hooks/useCompact'
import { useDashboard } from '~/hooks/useDashboard'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useSpending } from '~/hooks/useSpending'
import { useToast } from '~/hooks/useToast'
import { listConnections, removeConnection, renewConnection } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import { errorText } from '~/lib/error-text'
import { formatCount } from '~/lib/money'
import type { RemovedStatement } from '~/lib/spending/removal'
import type { Statement } from '~/lib/spending/schema'
import { ConnectionItem } from './accounts/ConnectionItem'
import { StatementItem } from './accounts/StatementItem'
import { ChooseAccountsDialog } from './ChooseAccountsDialog'
import { ConnectBankDialog } from './ConnectBankDialog'

const routeApi = getRouteApi('/dashboard/accounts')

const accountsWord = (n: number) => `${n} ${n === 1 ? 'account' : 'accounts'}`

export function AccountsPage() {
  const d = useDashboard()
  const { sync, removeStatement, importStatement, unhideTransactions, forgetHiddenAccounts } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const wide = !useCompact()
  const { account: deepAccount, connect: connectNow, upload: uploadNow } = routeApi.useSearch()
  const navigate = routeApi.useNavigate()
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

  // From a transaction's details: open its bank's accounts with it unticked, then tidy the address.
  useEffect(() => {
    if (!deepAccount || connections === null) return
    const owner = connections.find((c) => c.linkedAccountIds.length > 0 && c.available.some((a) => a.id === deepAccount))
    if (owner) {
      setPanel('banks')
      setChoosing({ connection: owner, off: deepAccount })
    }
    void navigate({ search: (prev) => ({ ...prev, account: undefined }), replace: true })
  }, [deepAccount, connections, navigate])

  // From "Connect a bank" elsewhere; the address is tidied so Back or a refresh doesn't open it again.
  useEffect(() => {
    if (!connectNow) return
    setPanel('banks')
    setConnect({})
    void navigate({ search: (prev) => ({ ...prev, connect: undefined }), replace: true })
  }, [connectNow, navigate])

  // From Ask ORORA's "Upload a statement", tidied the same way.
  useEffect(() => {
    if (!uploadNow) return
    setPanel('statements')
    setUploading(true)
    void navigate({ search: (prev) => ({ ...prev, upload: undefined }), replace: true })
  }, [uploadNow, navigate])

  // After any change at a bank, re-sync so its transactions are added or removed.
  async function afterChange(message: string) {
    await refresh()
    sync()
    notify({ message })
  }

  // Lets a reconnect bring everything back; on failure "Bring back" still works, so it only warns.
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
  // No bank at all is a perfectly good way to use ORORA.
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
