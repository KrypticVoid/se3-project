import { useFlag } from '~/hooks/useFlags'
import { forgetReads } from '~/lib/ai/client'
import { track } from '~/lib/analytics'
import { setPreferences, usePreferences } from '~/lib/preferences'

/**
 * Profile → Your data: the two AI features that send something without being
 * asked a question each time, with what each one sends. Saved on this device.
 * Hidden when the account doesn't have ORORA's AI.
 */
export function AiPreferences() {
  const enabled = useFlag('ask-orora')
  const { aiRead, aiSort } = usePreferences()
  if (!enabled) return null
  return (
    <>
      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={aiRead === true}
          onChange={(e) => {
            track('ai_read_answered', { choice: e.target.checked ? 'on' : 'off' })
            if (!e.target.checked) forgetReads()
            setPreferences({ aiRead: e.target.checked })
          }}
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
        />
        <span>
          <span className="font-semibold text-ink">ORORA’s read on the overview</span>
          <span className="block text-foreground-secondary">
            Claude, from Anthropic, sums up the period you’re looking at. It’s sent that period’s totals, categories, top merchants,
            budgets and goals; ORORA keeps no copy.
          </span>
        </span>
      </label>
      <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={aiSort}
          onChange={(e) => setPreferences({ aiSort: e.target.checked })}
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
        />
        <span>
          <span className="font-semibold text-ink">Sort statements with AI</span>
          <span className="block text-foreground-secondary">
            When you upload a statement, purchases ORORA hasn’t seen before are sorted by Claude straight away: only their names and
            amounts are sent. You still review every row before importing.
          </span>
        </span>
      </label>
    </>
  )
}
