import { formatMoneyWhole } from '~/lib/money'
import type { GoalRow } from '~/lib/spending/insights'

/** One quiet line under a goal's name: what's left, never a bar. */
export const goalLeft = (row: GoalRow) =>
  row.goal.kind === 'debt' ? `${formatMoneyWhole(row.current)} owed` : row.remaining > 0 ? `${formatMoneyWhole(row.remaining)} to go` : 'Reached'
