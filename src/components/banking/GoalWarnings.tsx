import type { Account, Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** One quiet line per goal that would stop updating. */
export function GoalWarnings({ goals, accounts }: { goals: Goal[]; accounts: Account[] }) {
  if (!goals.length) return null
  return (
    <>
      {goals.map((goal) => {
        const account = accounts.find((candidate) => candidate.id === goal.accountId)
        return (
          <p key={goal.id} className="mt-1.5 text-sm text-foreground-secondary">
            {account ? messages.banking_goal_warning({ goal: goal.name, account: account.name }) : messages.banking_goal_warning_card({ goal: goal.name })}
          </p>
        )
      })}
    </>
  )
}
