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

/*
 * The account's backup of the customer's own settings: budgets, goals,
 * category changes, transactions they added or imported, statements, bank
 * transactions they removed from ORORA, transactions they count towards a goal,
 * and the choices that follow them (AI mode).
 * It's what makes them follow the customer to another device, or come back
 * after this browser's storage is cleared.
 *
 * The server only ever gets the sealed envelopes (src/server/backup-api.server.ts):
 * the same ciphertext this device stores, which only the account's data key opens.
 *
 * A change counts once the backup has it: it's saved there first, from the
 * version this device last saw, then here. If another device saved since, the
 * change is made again on top of that copy, so neither overwrites the other.
 * If the server can't be reached, the change fails and nothing is half-saved.
 * Opening the app, or coming back to it, catches up with other devices.
 *
 * The shared demo account has no backup; its changes stay on each device.
 */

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

/**
 * Writes to a setting take turns on its lock, across tabs. An import writes
 * transactions and statements together; removed bank rows share their lock.
 * Goal links share the goals' lock, as removing a goal drops its links too.
 */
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

/** Accounts the server keeps no backup for (the demo account): their changes are saved on this device only. */
const deviceOnly = new Set<string>()

/** Another device kept changing the same thing while this one tried to save. */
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

/**
 * Take the backup's copies where they're newer than this device's. A copy
 * changed here that the backup doesn't have yet is merged with the backup's
 * rather than replaced, and stays pending until it's saved. Call it holding
 * the settings' lock. True when anything on this device changed.
 */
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

/**
 * Change some of the customer's settings: open the latest copies, apply
 * `change` (which must not modify what it's given, as it may run again), and
 * save the result to the backup and then this device, as described above.
 */
export function editSettings<N extends BackedUpSetting>(
  userId: string,
  names: readonly [N, ...N[]],
  change: (current: Pick<SettingValues, N>) => Pick<SettingValues, N>,
): Promise<void> {
  return queued(`${userId}:${LOCKS[names[0]]}`, async () => {
    let stored = await vaultDb.getStoredSettings(userId)
    for (let attempt = 1; ; attempt++) {
      const next = change(await openValues(userId, names, stored))
      const sealed: Partial<Record<SettingName, Envelope>> = Object.fromEntries(
        await Promise.all(names.map(async (name) => [name, await sealSetting(userId, name, next[name])] as const)),
      )
      if (deviceOnly.has(userId)) {
        await vaultDb.putSettings(userId, sealed, { pending: true })
        break
      }
      const outcome = await save(names.map((name) => ({ name, baseVersion: stored[name]?.version ?? 0, envelope: sealed[name]! })))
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

/**
 * Catch up with the account's backup: take what other devices saved, then save
 * whatever this device has that the backup doesn't (changes from before
 * backups existed). Says whether the account has a backup, and whether
 * anything on this device changed.
 */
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
