import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectBankDialog } from '~/components/banking/ConnectBankDialog'
import { StatementDialog } from '~/components/banking/StatementDialog'
import FormAlert from '~/components/ui/FormAlert'
import { useToast } from '~/components/ui/Toast'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { ApiError } from '~/lib/api'
import { markStarted, refreshUser } from '~/lib/auth-client'
import { listConnections } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import type { Statement } from '~/lib/spending/schema'
import { Choice, StepHeading } from './parts'

/**
 * Step 2: how the person would like to start. ORORA works with no bank at
 * all, so every choice is equal: bring in a bank, a statement, or nothing yet.
 * Only finishing is recorded (the server learns that the welcome is done,
 * never which way): a dialog closed halfway leaves them here, free to choose
 * again. A connection left halfway (at the bank's approval) is offered first.
 */
export function StartStep({
  line,
  onStatement,
}: {
  line: string | null
  /** A statement came in: the page can open the app on the period it covers. */
  onStatement?: (statement: Statement) => void
}) {
  const { dashboard, sync } = useSpending()
  const { notify } = useToast()
  const [connect, setConnect] = useState<{ resume?: Connection } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [waiting, setWaiting] = useState<Connection | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [failed, setFailed] = useState<{ message: string; retry: () => void } | null>(null)
  /** The bank just linked in the dialog, until it closes. */
  const linked = useRef<Connection | null>(null)

  const lookForWaiting = useCallback(async () => {
    try {
      const connections = await listConnections()
      setWaiting(connections.find((c) => c.status === 'pending') ?? null)
    } catch {
      // Only an offer to resume: without it, "Connect a bank" still works.
    }
  }, [])

  useEffect(() => {
    void lookForWaiting()
  }, [lookForWaiting])

  /**
   * The welcome is done: the server notes it, and the page moves on to the app.
   * Only analytics (with consent) hears which way they started; the server never does.
   */
  async function finish(choice: 'bank' | 'statement' | 'skip', message: string | null) {
    setFailed(null)
    setFinishing(true)
    try {
      await markStarted()
      track('onboarding_started', { choice })
      if (message) notify({ message })
      // The welcome page sees the account has started and opens the app.
    } catch (error) {
      setFinishing(false)
      // The code was replaced elsewhere meanwhile: the account says so, and step 1 comes back.
      if (error instanceof ApiError && error.code === 'recovery_unsaved') return void refreshUser().catch(() => undefined)
      setFailed({
        message: error instanceof Error && error.message ? error.message : 'That didn’t go through. Please try again.',
        retry: () => void finish(choice, message),
      })
    }
  }

  const busy = finishing || connect !== null || uploading

  return (
    <div>
      <StepHeading line={line} title="How would you like to start?">
        Bring in what you’ve already spent, or begin with a clean page. Whatever you choose, you can change it later.
      </StepHeading>

      <ul className="mt-6 flex flex-col gap-2.5" aria-busy={finishing}>
        {waiting && (
          <li>
            <Choice
              illustration="card"
              title={`Finish connecting ${waiting.institutionName}`}
              line="You started this earlier. Pick up where you left off."
              onClick={() => setConnect({ resume: waiting })}
              disabled={busy}
            />
          </li>
        )}
        <li>
          <Choice
            illustration="card"
            title="Connect a bank"
            line="ORORA Bank or another bank. Read-only, and you can remove it any time."
            onClick={() => setConnect({})}
            disabled={busy}
          />
        </li>
        <li>
          <Choice
            illustration="receipt"
            title="Upload a statement"
            line={dashboard ? 'A CSV, OFX or PDF from any bank. You check every row first.' : 'Getting ready…'}
            onClick={() => setUploading(true)}
            // The statement reader checks rows against what's already here, so it waits for the first load.
            disabled={busy || !dashboard}
          />
        </li>
        <li>
          <Choice
            illustration="goal"
            title="Not now, I’ll add things myself"
            line="Start with a clean page and add what you spend as you go."
            onClick={() => void finish('skip', 'You’re all set. Add your first transaction whenever you’re ready.')}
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
              Try again
            </button>
          </div>
        ) : (
          <p role="status" className="text-center text-sm text-foreground-muted">
            {finishing ? 'Opening ORORA…' : 'You can connect banks or upload statements any time in Accounts.'}
          </p>
        )}
      </div>

      <ConnectBankDialog
        open={connect !== null}
        resume={connect?.resume}
        onConnected={(connection) => {
          linked.current = connection
          // Start bringing its transactions in now, while the person reads the last screen.
          sync()
        }}
        onClose={() => {
          setConnect(null)
          const done = linked.current
          linked.current = null
          if (done) void finish('bank', `${done.institutionName} connected. Bringing in your transactions…`)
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
