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
import type { Statement } from '~/lib/spending/schema'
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
      setWaiting(connections.find((c) => c.status === 'pending') ?? null)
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
            <StartChoice
              illustration="card"
              title={`Finish connecting ${waiting.institutionName}`}
              line="You started this earlier. Pick up where you left off."
              onClick={() => setConnect({ resume: waiting })}
              disabled={busy}
            />
          </li>
        )}
        <li>
          <StartChoice
            illustration="card"
            title="Connect a bank"
            line="ORORA Bank or another bank. Read-only, and you can remove it any time."
            onClick={() => setConnect({})}
            disabled={busy}
          />
        </li>
        <li>
          <StartChoice
            illustration="receipt"
            title="Upload a statement"
            line={dashboard ? 'A CSV, OFX or PDF from any bank. You check every row first.' : 'Getting ready…'}
            onClick={() => setUploading(true)}
            // The reader checks rows against what's already here, so it waits for the first load.
            disabled={busy || !dashboard}
          />
        </li>
        <li>
          <StartChoice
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
          // Start bringing its transactions in while the person reads the last screen.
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
