import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { StatementDialog } from '~/components/banking/StatementDialog'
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
import * as messages from '~/paraglide/messages.js'
import { ConnectionItem } from './accounts/ConnectionItem'
import { StatementItem } from './accounts/StatementItem'
import { ChooseAccountsDialog } from './ChooseAccountsDialog'
import { ConnectBankDialog } from './ConnectBankDialog'

const routeApi = getRouteApi('/dashboard/accounts')

export function AccountsPage() {
  const dashboard = useDashboard()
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
    } catch (error) {
      setLoadError(errorText(error))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // From a transaction's details: open its bank's accounts with it unticked, then tidy the address.
  useEffect(() => {
    if (!deepAccount || connections === null) return
    const owner = connections.find((connection) => connection.linkedAccountIds.length > 0 && connection.available.some((account) => account.id === deepAccount))
    if (owner) {
      setPanel('banks')
      setChoosing({ connection: owner, off: deepAccount })
    }
    void navigate({ search: (previous) => ({ ...previous, account: undefined }), replace: true })
  }, [deepAccount, connections, navigate])

  // From "Connect a bank" elsewhere; the address is tidied so Back or a refresh doesn't open it again.
  useEffect(() => {
    if (!connectNow) return
    setPanel('banks')
    setConnect({})
    void navigate({ search: (previous) => ({ ...previous, connect: undefined }), replace: true })
  }, [connectNow, navigate])

  // From Ask ORORA's "Upload a statement", tidied the same way.
  useEffect(() => {
    if (!uploadNow) return
    setPanel('statements')
    setUploading(true)
    void navigate({ search: (previous) => ({ ...previous, upload: undefined }), replace: true })
  }, [uploadNow, navigate])

  // After any change at a bank, re-sync so its transactions are added or removed.
  async function afterChange(message: string) {
    await refresh()
    sync()
    notify({ message })
  }

  // Lets a reconnect bring everything back; on failure "Bring back" still works, so it only warns.
  async function forgetRemovals(accountIds: string[]) {
    if (!dashboard.hidden.some((hidden) => accountIds.includes(hidden.accountId))) return
    await forgetHiddenAccounts(accountIds).catch((error: unknown) => console.warn('[accounts] couldn’t forget removed transactions', error))
  }

  async function removeBank(connection: Connection) {
    await removeConnection(connection.id)
    await forgetRemovals(connection.available.map((account) => account.id))
    await afterChange(messages.banking_toast_bank_removed({ bank: connection.institutionName }))
  }

  async function bringBack(ids: string[]) {
    const ok = await safely(() => unhideTransactions(ids), messages.banking_bring_back_error())
    if (ok) notify({ message: messages.banking_toast_brought_back({ count: ids.length, shown: formatCount(ids.length) }) })
  }

  async function removeWholeStatement(statement: Statement) {
    let removed: RemovedStatement | null = null
    const ok = await safely(async () => {
      removed = await removeStatement(statement.id)
    }, messages.banking_statement_remove_error({ fileName: statement.fileName }))
    if (!ok) return
    const undo = removed as RemovedStatement | null
    const count = undo?.rows.length ?? statement.imported
    notify({
      message: messages.banking_toast_statement_removed({ count, shown: formatCount(count), fileName: statement.fileName }),
      action: undo ? { label: messages.common_undo(), onClick: () => void safely(() => importStatement(undo.statement, undo.rows)) } : undefined,
    })
  }

  const active = (connections ?? []).filter((connection) => connection.status !== 'revoked')
  // No bank at all is a perfectly good way to use ORORA.
  const noBanks = connections !== null && !loadError && active.length === 0
  const goals = dashboard.goals.map((goal) => goal.goal)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabList
        idPrefix="accounts"
        label={messages.banking_tabs_label()}
        className="mx-5 mb-3 shrink-0 sm:mx-7 lg:hidden"
        value={panel}
        onChange={setPanel}
        tabs={[
          { id: 'banks', label: messages.banking_banks_tab() },
          { id: 'statements', label: dashboard.statements.length ? messages.banking_statements_tab_count({ count: dashboard.statements.length }) : messages.banking_statements_tab() },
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
                {messages.banking_banks_title()}
              </h2>
              <p className="text-sm text-foreground-secondary">{messages.banking_banks_subtitle()}</p>
            </div>
            {!noBanks && (
              <button type="button" onClick={() => setConnect({})} className="btn btn-primary px-3 text-sm">
                <Icon name="link" className="size-4" />
                {messages.banking_connect_button()}
              </button>
            )}
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {loadError && (
              <p className="py-4 text-sm text-danger-text">
                {loadError}{' '}
                <button type="button" onClick={() => void refresh()} className="inline-action font-medium underline">
                  {messages.common_try_again()}
                </button>
              </p>
            )}
            {connections === null && !loadError && <p className="py-4 text-sm text-foreground-secondary">{messages.banking_banks_loading()}</p>}

            {active.length > 0 && (
              <ul className="divide-y divide-border-light">
                {active.map((connection) => (
                  <ConnectionItem
                    key={connection.id}
                    connection={connection}
                    goals={goals}
                    hidden={dashboard.hidden}
                    onResume={() => setConnect({ resume: connection })}
                    onRenew={async () => {
                      await renewConnection(connection.id)
                      await afterChange(messages.banking_toast_bank_renewed({ bank: connection.institutionName }))
                    }}
                    onChoose={() => setChoosing({ connection })}
                    onRemove={() => removeBank(connection)}
                    onBringBack={bringBack}
                  />
                ))}
              </ul>
            )}
            {noBanks && (
              <EmptyState
                illustration="key"
                title={messages.banking_banks_empty_title()}
                action={
                  <button type="button" onClick={() => setConnect({})} className="btn btn-primary px-4 text-sm">
                    <Icon name="link" className="size-4" />
                    {messages.banking_connect_button()}
                  </button>
                }
              >
                {messages.banking_banks_empty_body()}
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
                {messages.banking_statements_title()}
              </h2>
              <p className="text-sm text-foreground-secondary">{messages.banking_statements_subtitle()}</p>
            </div>
            {dashboard.statements.length > 0 && (
              <button type="button" onClick={() => setUploading(true)} className="btn btn-primary px-3 text-sm">
                <Icon name="upload" className="size-4" />
                {messages.banking_statement_upload_button()}
              </button>
            )}
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {dashboard.statements.length === 0 ? (
              <EmptyState
                illustration="receipt"
                title={messages.banking_statements_empty_title()}
                action={
                  <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-4 text-sm">
                    <Icon name="upload" className="size-4" />
                    {messages.banking_statement_upload_button()}
                  </button>
                }
              >
                {messages.banking_statements_empty_body()}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border-light">
                {dashboard.statements.map((statement) => (
                  <StatementItem key={statement.id} statement={statement} onRemove={() => removeWholeStatement(statement)} />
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
        onConnected={(connection) => {
          void afterChange(messages.banking_toast_bank_connected({ bank: connection.institutionName }))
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
            const synced = { count: updated.linkedAccountIds.length, bank: updated.institutionName }
            await afterChange(turnedOff.length ? messages.banking_toast_accounts_synced_others_leaving(synced) : messages.banking_toast_accounts_synced(synced))
          })()
        }}
        onRemoveBank={async () => {
          const connection = choosing?.connection
          if (!connection) return
          await removeBank(connection)
          setChoosing(null)
        }}
      />
      <StatementDialog open={uploading} dashboard={dashboard} onClose={() => setUploading(false)} />
    </div>
  )
}
