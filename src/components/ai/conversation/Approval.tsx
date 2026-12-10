import { useMemo } from 'react'
import { Icon } from '~/components/ui/Icon'
import { useAiMode } from '~/hooks/useAiMode'
import { useSpending } from '~/hooks/useSpending'
import { usePreferences } from '~/hooks/usePreferences'
import { useThemePreference } from '~/hooks/useThemePreference'
import { appSettings } from '~/lib/ai/answers'
import { rememberAnswer } from '~/lib/ai/approved'
import { proposalFor } from '~/lib/ai/proposals'
import { track } from '~/lib/analytics'
import * as messages from '~/paraglide/messages.js'

/** A change the model proposed, shown in full, waiting for a yes or a no. */
export function Approval({
  toolCallId,
  toolName,
  args,
  disabled,
  onAnswer,
}: {
  toolCallId: string
  toolName: string
  args: unknown
  disabled: boolean
  onAnswer: (yes: boolean) => void
}) {
  const { dashboard } = useSpending()
  const { choices } = useAiMode()
  const theme = useThemePreference()
  const prefs = usePreferences()
  const proposal = useMemo(
    () => (dashboard ? proposalFor(toolName, args, dashboard, appSettings(theme, prefs, choices)) : null),
    [toolName, args, dashboard, theme, prefs, choices],
  )
  if (!proposal) return null
  const answer = (yes: boolean) => {
    track('ask_orora_change', { tool: toolName, approved: yes })
    // A change that can't be made still runs, so its reason reaches the model.
    const runs = yes || proposal.problem !== null
    // It's made only if it still reads as shown here.
    if (runs) rememberAnswer(toolCallId, proposal)
    onAnswer(runs)
  }
  return (
    <div className="glass animate-settle p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name={proposal.problem ? 'info' : proposal.removes ? 'trash' : 'sparkle'} className={`size-4 ${proposal.removes ? 'text-danger-text' : 'text-accent-text'}`} />
        {proposal.title}
      </p>
      {proposal.problem ? (
        <p className="mt-1.5 text-sm text-foreground-secondary">{proposal.problem}</p>
      ) : (
        <>
          {proposal.lines.map((line, i) => (
            <p key={i} className={i === 0 ? 'mt-1.5 text-md text-ink' : 'mt-0.5 text-sm text-foreground-secondary'}>
              {line}
            </p>
          ))}
          {proposal.note && <p className="mt-1 text-sm text-foreground-secondary">{proposal.note}</p>}
          <p className="mt-1.5 text-xs text-foreground-muted">{messages.ai_approval_reassurance()}</p>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!proposal.problem && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => answer(true)}
            className={`btn min-h-10 px-4 text-sm ${proposal.removes ? 'btn-danger' : 'btn-primary'}`}
          >
            {proposal.confirm}
          </button>
        )}
        <button type="button" disabled={disabled} onClick={() => answer(false)} className={`btn min-h-10 px-4 text-sm ${proposal.problem ? 'btn-secondary' : 'btn-ghost'}`}>
          {proposal.problem ? messages.common_dismiss() : messages.ai_approval_not_now()}
        </button>
      </div>
    </div>
  )
}
