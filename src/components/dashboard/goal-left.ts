import { formatMoneyWhole } from '~/lib/money'
import type { GoalRow } from '~/lib/spending/insights'
import { m } from '~/paraglide/messages.js'

/** One quiet line under a goal's name: what's left, never a bar. */
export const goalLeft = (row: GoalRow) =>
  row.goal.kind === 'debt'
    ? m.plan_goal_left_owed({ amount: formatMoneyWhole(row.current) })
    : row.remaining > 0
      ? m.plan_goal_left_to_go({ amount: formatMoneyWhole(row.remaining) })
      : m.plan_goal_left_reached()
