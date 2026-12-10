import { formatMoneyWhole } from '~/lib/money'
import type { GoalRow } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

/** One quiet line under a goal's name: what's left, never a bar. */
export const goalLeft = (row: GoalRow) =>
  row.goal.kind === 'debt'
    ? messages.plan_goal_left_owed({ amount: formatMoneyWhole(row.current) })
    : row.remaining > 0
      ? messages.plan_goal_left_to_go({ amount: formatMoneyWhole(row.remaining) })
      : messages.plan_goal_left_reached()
