import type { z } from 'zod'
import { AI_DEFAULTS } from '~/lib/ai/mode'
import { ApiError, apiRequest } from '~/lib/api'
import { registerSignOutCleanup } from '~/lib/session-reset'
import { vaultDb, type StoredSetting } from '~/lib/vault-db'
import { mergeSetting, type SettingValues } from './merge'
import {
  accountPreferencesSchema,
  BACKED_UP_SETTINGS,
  backupConflictSchema,
  backupPullSchema,
  backupSavedSchema,
  goalLinksSchema,
  goalsSchema,
  hiddenTransactionsSchema,
  manualTransactionsSchema,
  overridesSchema,
  statementsSchema,
  storedBudgetsSchema,
  type BackedUpSetting,
  type BackupItem,
  type Envelope,
  type SettingName,
} from './schema'
import { openSetting, requestPersistence, sealSetting } from './sealed'

// A change is saved to the backup first, from the version this device last saw, then here. If
// another device saved since, it's made again on top of that copy, so neither overwrites the other.

const SHAPES: { [N in BackedUpSetting]: { schema: z.ZodType<SettingValues[N]>; empty: () => SettingValues[N] } } = {
  budgets: { schema: storedBudgetsSchema, empty: () => [] },
  goals: { schema: goalsSchema, empty: () => [] },
  overrides: { schema: overridesSchema, empty: () => ({}) },
  manual: { schema: manualTransactionsSchema, empty: () => [] },
  statements: { schema: statementsSchema, empty: () => [] },
  preferences: { schema: accountPreferencesSchema, empty: () => ({ ai: AI_DEFAULTS }) },
  hidden: { schema: hiddenTransactionsSchema, empty: () => [] },
  goalLinks: { schema: goalLinksSchema, empty: () => ({}) },
}

// Settings written together share a lock: an import writes rows and statements together, and
// removing a goal drops its links.
const LOCKS: Record<BackedUpSetting, string> = {
  budgets: 'budgets',
  goals: 'goals',
  overrides: 'overrides',
  manual: 'own',
  statements: 'own',
  preferences: 'preferences',
  hidden: 'own',
  goalLinks: 'goals',
}

/** Accounts without a backup (the demo account): changes stay on this device. */
const deviceOnly = new Set<string>()

export class BackupConflictError extends Error {
  constructor() {
    super('This was being changed on another device at the same moment. Please try again.')
    this.name = 'BackupConflictError'
  }
}

const queues = new Map<string, Promise<unknown>>()
// Nothing queued for an ended session waits ahead of the next one.
registerSignOutCleanup(() => {
  deviceOnly.clear()
  queues.clear()
})
function queued<T>(key: string, task: () => Promise<T>): Promise<T> {
  const locked = () =>
    typeof navigator !== 'undefined' && navigator.locks
      ? (navigator.locks.request(`orora:${key}`, task) as Promise<T>)
      : task()
  const next = (queues.get(key) ?? Promise.resolve()).then(locked)
  queues.set(key, next.catch(() => undefined))
  return next
}

const openOne = <N extends BackedUpSetting>(userId: string, name: N, envelope: Envelope | undefined) =>
  openSetting(userId, name, envelope, SHAPES[name].schema as z.ZodType<SettingValues[N]>, SHAPES[name].empty() as SettingValues[N])

async function openValues<N extends BackedUpSetting>(
  userId: string,
  names: readonly N[],
  stored: Partial<Record<SettingName, StoredSetting>>,
): Promise<Pick<SettingValues, N>> {
  const opened = await Promise.all(names.map(async (name) => [name, await openOne(userId, name, stored[name]?.envelope)] as const))
  return Object.fromEntries(opened) as Pick<SettingValues, N>
}

type Saved = { saved: Partial<Record<BackedUpSetting, number>> } | { current: BackupItem[] } | { deviceOnly: true }

async function save(items: { name: BackedUpSetting; baseVersion: number; envelope: Envelope }[]): Promise<Saved> {
  try {
    const body = await apiRequest('/api/backup', { method: 'PUT', body: JSON.stringify({ items }) })
    return { saved: backupSavedSchema.parse(body).versions }
  } catch (error) {
    if (error instanceof ApiError && error.code === 'conflict') return { current: backupConflictSchema.parse(error.body).current }
    if (error instanceof ApiError && error.code === 'demo_locked') return { deviceOnly: true }
    throw error
  }
}

/** Hold the settings' lock. Local copies not yet backed up are merged, not replaced. */
async function adopt(userId: string, items: BackupItem[]): Promise<boolean> {
  const stored = await vaultDb.getStoredSettings(userId)
  let changed = false
  for (const item of items) {
    const mine = stored[item.name]
    if (mine && !mine.pending && mine.version === item.version) continue
    const at = { versions: { [item.name]: item.version } }
    if (mine && (mine.pending || mine.version > item.version)) {
      // Not in the backup yet, or the backup lost it: keep it, joined with whatever the backup has.
      if (!item.envelope) {
        await vaultDb.putSettings(userId, { [item.name]: mine.envelope }, { ...at, pending: true })
        continue
      }
      const merged = mergeSetting(item.name, await openOne(userId, item.name, item.envelope), await openOne(userId, item.name, mine.envelope))
      await vaultDb.putSettings(userId, { [item.name]: await sealSetting(userId, item.name, merged) }, { ...at, pending: true })
      changed = true
      continue
    }
    if (item.envelope) {
      await vaultDb.putSettings(userId, { [item.name]: item.envelope }, at)
      changed = true
    }
  }
  return changed
}

/** `change` must not modify its input: it runs again if another device saved first. */
export function editSettings<N extends BackedUpSetting>(
  userId: string,
  names: readonly [N, ...N[]],
  change: (current: Pick<SettingValues, N>) => Pick<SettingValues, N>,
): Promise<void> {
  return queued(`${userId}:${LOCKS[names[0]]}`, async () => {
    let stored = await vaultDb.getStoredSettings(userId)
    for (let attempt = 1; ; attempt++) {
      const next = change(await openValues(userId, names, stored))
      const pairs = await Promise.all(names.map(async (name) => [name, await sealSetting(userId, name, next[name])] as const))
      const sealed: Partial<Record<SettingName, Envelope>> = Object.fromEntries(pairs)
      if (deviceOnly.has(userId)) {
        await vaultDb.putSettings(userId, sealed, { pending: true })
        break
      }
      const outcome = await save(pairs.map(([name, envelope]) => ({ name, baseVersion: stored[name]?.version ?? 0, envelope })))
      if ('saved' in outcome) {
        await vaultDb.putSettings(userId, sealed, { versions: outcome.saved })
        break
      }
      if ('deviceOnly' in outcome) {
        deviceOnly.add(userId)
        continue
      }
      if (attempt >= 3) throw new BackupConflictError()
      // Another device saved first: start again from its copies.
      await adopt(userId, outcome.current)
      stored = await vaultDb.getStoredSettings(userId)
    }
    void requestPersistence()
  })
}

/** Takes what other devices saved, then saves what this device has that the backup doesn't. */
export async function syncBackup(userId: string): Promise<{ enabled: boolean; changed: boolean }> {
  const stored = await vaultDb.getStoredSettings(userId)
  const have = BACKED_UP_SETTINGS.map((name) => {
    const mine = stored[name]
    return `${name}.${mine && !mine.pending ? mine.version : 0}`
  }).join(',')
  const backup = backupPullSchema.parse(await apiRequest(`/api/backup?have=${have}`))
  if (!backup.enabled) {
    deviceOnly.add(userId)
    return { enabled: false, changed: false }
  }
  deviceOnly.delete(userId)

  let changed = false
  for (const item of backup.items) {
    if (await queued(`${userId}:${LOCKS[item.name]}`, () => adopt(userId, [item]))) changed = true
  }
  const now = await vaultDb.getStoredSettings(userId)
  for (const name of BACKED_UP_SETTINGS) {
    if (now[name]?.pending) await editSettings(userId, [name], (values) => values)
  }
  return { enabled: true, changed }
}
