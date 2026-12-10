import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useId, useState } from 'react'
import { goalLeft } from '~/components/dashboard/goal-left'
import { Icon } from '~/components/ui/Icon'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useToast } from '~/hooks/useToast'
import { useDashboard } from '~/hooks/useDashboard'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatDay } from '~/lib/dates'
import { formatMoney } from '~/lib/money'
import { accountLabel } from '~/lib/spending/accounts'
import { goalsToCount, linkStatus, summarizeLink } from '~/lib/spending/goal-links'
import { followingGoal, type DashboardTransaction } from '~/lib/spending/insights'
import type { Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** How it counts towards a goal, or a quiet "Count towards a goal" when one could take it. */
export function GoalLine({ t, goal }: { t: DashboardTransaction; goal: Goal | undefined }) {
  const d = useDashboard()
  const { linkToGoal, unlinkFromGoal } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const listId = useId()
  const goals = d.goals.map((g) => g.goal)
  const choices = goalsToCount(t, goals, d.allTransactions)
  const follower = followingGoal(t, goals)
  // The other side of this move (the payment as the card saw it, say) already counts towards a goal.
  const mirror = choices.length ? undefined : goals.map((g) => linkStatus(t, g, goals, d.allTransactions)).find((s) => !s.ok && s.reason === 'mirror')

  async function count(target: Goal) {
    setBusy(true)
    const ok = await safely(() => linkToGoal(t.id, target.id), messages.transactions_goal_link_error({ merchant: t.merchant, goal: target.name }))
    setBusy(false)
    if (!ok) return
    setChoosing(false)
    track('goal_linked', { source: t.source ?? 'bank' })
    notify({
      message: summarizeLink(t, target.name),
      action: { label: messages.common_undo(), onClick: () => void safely(() => unlinkFromGoal(t.id)) },
    })
  }

  async function stop(from: Goal) {
    setBusy(true)
    const ok = await safely(() => unlinkFromGoal(t.id), messages.transactions_goal_unlink_error({ merchant: t.merchant }))
    setBusy(false)
    if (!ok) return
    notify({
      message: messages.transactions_toast_goal_unlinked({ merchant: t.merchant, goal: from.name }),
      action: { label: messages.common_undo(), onClick: () => void safely(() => linkToGoal(t.id, from.id)) },
    })
  }

  if (t.goalLinked && goal) {
    return (
      <p className="text-sm text-foreground-secondary">
        <ParaglideMessage
          message={messages.transactions_goal_counts_towards}
          inputs={{ name: goal.name }}
          markup={{ goal: ({ children }) => <span className="text-ink">{children}</span> }}
        />
        <span aria-hidden="true"> · </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void stop(goal)}
          className="rounded-sm text-accent-text underline-offset-2 hover:underline disabled:opacity-60"
        >
          {messages.transactions_goal_stop_button()}
        </button>
      </p>
    )
  }
  if (goal) {
    return (
      <p className="text-sm text-foreground-secondary">
        <ParaglideMessage
          message={messages.transactions_goal_moves}
          inputs={{ name: goal.name }}
          markup={{ goal: ({ children }) => <span className="text-ink">{children}</span> }}
        />
      </p>
    )
  }
  if (follower) {
    return (
      <p className="text-sm text-foreground-secondary">
        <ParaglideMessage
          message={messages.transactions_goal_followed}
          inputs={{ name: follower.name }}
          markup={{ goal: ({ children }) => <span className="text-ink">{children}</span> }}
        />
      </p>
    )
  }
  if (mirror?.reason === 'mirror') {
    const twin = { merchant: mirror.twin.merchant, date: formatDay(mirror.twin.date), account: accountLabel(mirror.twin.accountId, d.accounts) }
    return (
      <p className="text-sm text-foreground-secondary">
        {mirror.goal ? (
          <ParaglideMessage
            message={messages.transactions_goal_mirror}
            inputs={{ ...twin, name: mirror.goal.name }}
            markup={{ goal: ({ children }) => <span className="text-ink">{children}</span> }}
          />
        ) : (
          <ParaglideMessage
            message={messages.transactions_goal_mirror_unnamed}
            inputs={twin}
            markup={{ goal: ({ children }) => <span className="text-ink">{children}</span> }}
          />
        )}
      </p>
    )
  }
  if (choices.length === 0) return null
  return (
    <div>
      <button
        type="button"
        aria-expanded={choosing}
        aria-controls={listId}
        onClick={() => setChoosing((open) => !open)}
        className="-my-2 inline-flex min-h-10 items-center gap-1.5 rounded-control text-sm text-accent-text hover:underline"
      >
        <Icon name="flag" className="size-4" />
        {messages.transactions_goal_count_button()}
      </button>
      {choosing && (
        <div id={listId}>
          <p className="mt-2 text-sm text-foreground-secondary">
            {t.amount < 0
              ? messages.transactions_goal_explain_out({ amount: formatMoney(Math.abs(t.amount)) })
              : messages.transactions_goal_explain_in({ amount: formatMoney(Math.abs(t.amount)) })}
          </p>
          <div role="group" aria-label={messages.transactions_goal_choices_label()} className="mt-2.5 flex flex-col gap-1.5">
            {choices.map((g) => {
              const row = d.goals.find((r) => r.goal.id === g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void count(g)}
                  className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-control border border-border-light bg-card px-3 py-2 text-left transition-colors hover:border-border-control hover:bg-surface disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex size-9 shrink-0 items-center justify-center rounded-control text-ink ${g.kind === 'save' ? 'bg-tint-mint' : 'bg-tint-peach'}`}
                  >
                    <Icon name={g.kind === 'save' ? 'savings' : 'debt'} className="size-[50%]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-md text-ink">{g.name}</span>
                    {row && <span className="block truncate text-sm text-foreground-muted">{goalLeft(row)}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
