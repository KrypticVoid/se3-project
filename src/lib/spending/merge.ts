import type { BackedUpSetting, Budgets, Goals, Overrides, Statement, Transaction } from './schema'

/** Each backed-up setting, opened. */
export type SettingValues = {
  budgets: Budgets
  goals: Goals
  overrides: Overrides
  manual: Transaction[]
  statements: Statement[]
}

/** The most each list may hold (what its schema accepts), so a merge never makes a copy that won't open. */
const MOST = { budgets: 60, goals: 30, manual: 20_000, statements: 500 } as const

function byId<T extends { id: string }>(backup: T[], mine: T[], most: number): T[] {
  const ids = new Set(backup.map((x) => x.id))
  return [...backup, ...mine.filter((x) => !ids.has(x.id))].slice(0, most)
}

/**
 * Join a copy changed on this device, which never reached the backup (saved
 * before backups existed, or while the backup had lost it), with the backup's:
 * everything in either, and the backup's version of anything both have.
 *
 * Ordinary changes never need this: they're saved from the version they were
 * made on, and made again on top of a newer one (./backup.ts).
 */
export function mergeSetting<N extends BackedUpSetting>(name: N, backup: SettingValues[N], mine: SettingValues[N]): SettingValues[N] {
  if (name === 'overrides') return { ...(mine as Overrides), ...(backup as Overrides) } as SettingValues[N]
  const most = MOST[name as Exclude<BackedUpSetting, 'overrides'>]
  return byId(backup as { id: string }[], mine as { id: string }[], most) as SettingValues[N]
}
