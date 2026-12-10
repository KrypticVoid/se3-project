import { newerAi } from '~/lib/ai/mode'
import {
  MAX_GOAL_LINKS,
  type AccountPreferences,
  type BackedUpSetting,
  type Budgets,
  type GoalLinks,
  type Goals,
  type HiddenTransaction,
  type Overrides,
  type Statement,
  type Transaction,
} from './schema'

/** Each backed-up setting, opened. */
export type SettingValues = {
  budgets: Budgets
  goals: Goals
  overrides: Overrides
  manual: Transaction[]
  statements: Statement[]
  preferences: AccountPreferences
  hidden: HiddenTransaction[]
  goalLinks: GoalLinks
}

/** What each list's schema accepts, so a merge never makes a copy that won't open. */
const LIST_LIMITS = { budgets: 60, goals: 30, manual: 20_000, statements: 500, hidden: 5000 } as const

function mergeById<T extends { id: string }>(backup: T[], mine: T[], most: number): T[] {
  const ids = new Set(backup.map((item) => item.id))
  return [...backup, ...mine.filter((item) => !ids.has(item.id))].slice(0, most)
}

// Links have no time: the backup's wins where both link, one-sided links stay, and removed goals' don't count.
export function mergeGoalLinks(backup: GoalLinks, mine: GoalLinks): GoalLinks {
  const merged: GoalLinks = {}
  let count = 0
  for (const [transactionId, goalId] of [...Object.entries(backup), ...Object.entries(mine)]) {
    if (transactionId in merged) continue
    if (count >= MAX_GOAL_LINKS) break
    merged[transactionId] = goalId
    count++
  }
  return merged
}

// For a copy that never reached the backup: keeps both, the backup's on a clash, preferences by latest choice.
export function mergeSetting<N extends BackedUpSetting>(name: N, backup: SettingValues[N], mine: SettingValues[N]): SettingValues[N] {
  if (name === 'overrides') return { ...(mine as Overrides), ...(backup as Overrides) } as SettingValues[N]
  if (name === 'goalLinks') return mergeGoalLinks(backup as GoalLinks, mine as GoalLinks) as SettingValues[N]
  if (name === 'preferences') {
    const [theirs, ours] = [backup as AccountPreferences, mine as AccountPreferences]
    return { ...ours, ...theirs, ai: newerAi(theirs.ai, ours.ai) } as SettingValues[N]
  }
  const most = LIST_LIMITS[name as keyof typeof LIST_LIMITS]
  return mergeById(backup as { id: string }[], mine as { id: string }[], most) as SettingValues[N]
}
