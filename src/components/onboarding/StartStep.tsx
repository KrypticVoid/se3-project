import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectBankDialog } from '~/components/banking/ConnectBankDialog'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { FormAlert } from '~/components/ui/FormAlert'
import { useSpending } from '~/hooks/useSpending'
import { useToast } from '~/hooks/useToast'
import { track } from '~/lib/analytics'
import { ApiError } from '~/lib/api'
import { markStarted, refreshUser } from '~/lib/auth-client'
import { listConnections } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import { errorText } from '~/lib/error-text'
import type { Statement } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { StartChoice } from './StartChoice'
import { StepHeading } from './StepHeading'

/** Step 2: a bank, a statement or nothing yet; the server learns only that the welcome is done. */
export function StartStep({
  line,
  onStatement,
}: {
  line: string | null
  /** A statement came in, so the page can open the app on the period it covers. */
  onStatement?: (statement: Statement) => void
}) {
  const { dashboard, sync } = useSpending()
  const { notify } = useToast()
  const [connect, setConnect] = useState<{ resume?: Connection } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [waiting, setWaiting] = useState<Connection | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [failed, setFailed] = useState<{ message: string; retry: () => void } | null>(null)
  // The bank just linked in the dialog, until it closes.
  const linked = useRef<Connection | null>(null)

  const lookForWaiting = useCallback(async () => {
    try {
      const connections = await listConnections()
      setWaiting(connections.find((connection) => connection.status === 'pending') ?? null)
    } catch {
      // Only an offer to resume: without it, "Connect a bank" still works.
    }
  }, [])

  useEffect(() => {
    void lookForWaiting()
  }, [lookForWaiting])

  // Only analytics, with consent, hears which way they started; the server never does.
  async function finish(choice: 'bank' | 'statement' | 'skip', message: string | null) {
    setFailed(null)
    setFinishing(true)
    try {
      await markStarted()
      track('onboarding_started', { choice })
      if (message) notify({ message })
    } catch (error) {
      setFinishing(false)
      // The code was replaced elsewhere meanwhile: step 1 comes back.
      if (error instanceof ApiError && error.code === 'recovery_unsaved') return void refreshUser().catch(() => undefined)
      setFailed({
        message: errorText(error, messages.welcome_error_generic()),
        retry: () => void finish(choice, message),
      })
    }
  }

  const busy = finishing || connect !== null || uploading

  return (
    <div>
      <StepHeading line={line} title={messages.welcome_start_title()}>
        {messages.welcome_start_body()}
      </StepHeading>

      <ul className="mt-6 flex flex-col gap-2.5" aria-busy={finishing}>
        {waiting && (
          <li>
            <StartChoice
              illustration="card"
              title={messages.welcome_start_resume_title({ bank: waiting.institutionName })}
              line={messages.welcome_start_resume_line()}
              onClick={() => setConnect({ resume: waiting })}
              disabled={busy}
            />
          </li>
        )}
        <li>
          <StartChoice
            illustration="card"
            title={messages.welcome_start_bank_title()}
            line={messages.welcome_start_bank_line()}
            onClick={() => setConnect({})}
            disabled={busy}
          />
        </li>
        <li>
          <StartChoice
            illustration="receipt"
            title={messages.welcome_start_statement_title()}
            line={dashboard ? messages.welcome_start_statement_line() : messages.welcome_start_statement_loading()}
            onClick={() => setUploading(true)}
            // The reader checks rows against what's already here, so it waits for the first load.
            disabled={busy || !dashboard}
          />
        </li>
        <li>
          <StartChoice
            illustration="goal"
            title={messages.welcome_start_skip_title()}
            line={messages.welcome_start_skip_line()}
            onClick={() => void finish('skip', messages.welcome_start_skip_toast())}
            disabled={busy}
            quiet
          />
        </li>
      </ul>

      <div className="mt-4 flex flex-col gap-3">
        {failed ? (
          <div className="flex flex-col gap-3">
            <FormAlert message={failed.message} />
            <button type="button" onClick={failed.retry} className="btn btn-primary w-full px-5 py-3">
              {messages.common_try_again()}
            </button>
          </div>
        ) : (
          <p role="status" className="text-center text-sm text-foreground-muted">
            {finishing ? messages.welcome_opening() : messages.welcome_start_later_note()}
          </p>
        )}
      </div>

      <ConnectBankDialog
        open={connect !== null}
        resume={connect?.resume}
        onConnected={(connection) => {
          linked.current = connection
          // Start bringing its transactions in while the person reads the last screen.
          sync()
        }}
        onClose={() => {
          setConnect(null)
          const done = linked.current
          linked.current = null
          if (done) void finish('bank', messages.welcome_start_bank_toast({ bank: done.institutionName }))
          else void lookForWaiting()
        }}
      />
      {dashboard && (
        <StatementDialog open={uploading} dashboard={dashboard} onClose={() => setUploading(false)} onImported={(statement) => {
            onStatement?.(statement)
            void finish('statement', null)
          }}
        />
      )}
    </div>
  )
}
