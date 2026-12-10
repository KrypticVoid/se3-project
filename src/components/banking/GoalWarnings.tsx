import type { Account, Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** One quiet line per goal that would stop updating. */
export function GoalWarnings({ goals, accounts }: { goals: Goal[]; accounts: Account[] }) {
  if (!goals.length) return null
  return (
    <>
      {goals.map((g) => {
        const account = accounts.find((a) => a.id === g.accountId)
        return (
          <p key={g.id} className="mt-1.5 text-sm text-foreground-secondary">
            {account ? messages.banking_goal_warning({ goal: g.name, account: account.name }) : messages.banking_goal_warning_card({ goal: g.name })}
          </p>
        )
      })}
    </>
  )
}
