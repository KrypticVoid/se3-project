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

/** The most each list may hold (what its schema accepts), so a merge never makes a copy that won't open. */
const MOST = { budgets: 60, goals: 30, manual: 20_000, statements: 500, hidden: 5000 } as const

function byId<T extends { id: string }>(backup: T[], mine: T[], most: number): T[] {
  const ids = new Set(backup.map((x) => x.id))
  return [...backup, ...mine.filter((x) => !ids.has(x.id))].slice(0, most)
}

/**
 * Goal links carry no time, so "the newest wins" can't be told apart. The
 * backup's link wins for a transaction both copies link (each transaction
 * still points at one goal, so nothing counts twice), and links only one copy
 * has are kept, the backup's first, up to the limit. A link to a goal the
 * other device removed counts for nothing (buildDashboard skips links to goals
 * that don't exist) and is dropped the next time goals are removed.
 */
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

/**
 * Join a copy changed on this device, which never reached the backup (saved
 * before backups existed, or while the backup had lost it), with the backup's:
 * everything in either, and the backup's version of anything both have.
 * Preferences are choices rather than lists: the one made last wins (off wins
 * a tie, see src/lib/ai/mode.ts). Goal links: see mergeGoalLinks.
 *
 * Ordinary changes never need this: they're saved from the version they were
 * made on, and made again on top of a newer one (./backup.ts).
 */
export function mergeSetting<N extends BackedUpSetting>(name: N, backup: SettingValues[N], mine: SettingValues[N]): SettingValues[N] {
  if (name === 'overrides') return { ...(mine as Overrides), ...(backup as Overrides) } as SettingValues[N]
  if (name === 'goalLinks') return mergeGoalLinks(backup as GoalLinks, mine as GoalLinks) as SettingValues[N]
  if (name === 'preferences') {
    const [theirs, ours] = [backup as AccountPreferences, mine as AccountPreferences]
    return { ...ours, ...theirs, ai: newerAi(theirs.ai, ours.ai) } as SettingValues[N]
  }
  const most = MOST[name as keyof typeof MOST]
  return byId(backup as { id: string }[], mine as { id: string }[], most) as SettingValues[N]
}
