import * as messages from '~/paraglide/messages.js'
import type { SignOutReason } from './auth'
import { registerSignOutCleanup } from './session-reset'
import type { Envelope, SealedMonth, SettingName } from './spending/schema'

// Records are sealed with the data key, so a copy of this database shows only counts and dates.

const DB_NAME = 'orora-vault-2'
const DB_VERSION = 1

/** Sealed by the server under a key it held, before end-to-end encryption; unreadable now. */
const LEGACY_DB_NAME = 'orora-vault'

type MonthRecord = SealedMonth & { userId: string }
type SettingRecord = {
  userId: string
  name: SettingName
  envelope: Envelope
  savedAt: string
  /** Backed-up settings: the backup version this copy was made from (0: none yet). */
  version?: number
  /** Changed here but not in the backup yet (the demo account, or saved before backups). */
  pending?: boolean
}

export type StoredSetting = { envelope: Envelope; version: number; pending: boolean }

export type BackupState = { versions?: Partial<Record<SettingName, number>>; pending?: boolean }

export type VaultMeta = {
  userId: string
  syncedAt: string
  /** The calendar day that sync covered up to. */
  asOf: string
  historyFrom: string
  months: number
  transactions: number
}

export class VaultUnavailableError extends Error {
  constructor() {
    super(messages.error_vault_unavailable())
    this.name = 'VaultUnavailableError'
  }
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new VaultUnavailableError())
  if (!dbPromise) {
    try {
      indexedDB.deleteDatabase(LEGACY_DB_NAME)
    } catch {
      // Nothing to remove.
    }
  }
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('months', { keyPath: ['userId', 'month'] })
      db.createObjectStore('settings', { keyPath: ['userId', 'name'] })
      db.createObjectStore('meta', { keyPath: 'userId' })
    }
    request.onsuccess = () => {
      const db = request.result
      // Another tab upgraded the schema: let it, and reopen next time.
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    request.onerror = () => {
      dbPromise = null
      reject(new VaultUnavailableError())
    }
    request.onblocked = () => {
      dbPromise = null
      reject(new VaultUnavailableError())
    }
  })
  return dbPromise
}

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const committed = (dbTransaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    dbTransaction.oncomplete = () => resolve()
    dbTransaction.onerror = () => reject(dbTransaction.error)
    dbTransaction.onabort = () => reject(dbTransaction.error)
  })

/** Every compound key that starts with this user id. */
const ownedBy = (userId: string) => IDBKeyRange.bound([userId, ''], [userId, '￿'])

export const vaultDb = {
  /** Swap in a fresh sync atomically: old months go, new months, accounts and meta arrive together. */
  async replaceSync(userId: string, months: SealedMonth[], accounts: Envelope, meta: Omit<VaultMeta, 'userId'>) {
    const db = await openDb()
    const dbTransaction = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    const monthStore = dbTransaction.objectStore('months')
    monthStore.delete(ownedBy(userId))
    for (const month of months) monthStore.put({ ...month, userId } satisfies MonthRecord)
    dbTransaction.objectStore('settings').put({
      userId,
      name: 'accounts',
      envelope: accounts,
      savedAt: meta.syncedAt,
    } satisfies SettingRecord)
    dbTransaction.objectStore('meta').put({ ...meta, userId } satisfies VaultMeta)
    await committed(dbTransaction)
  },

  async getMonths(userId: string, wanted: string[]): Promise<SealedMonth[]> {
    const db = await openDb()
    const records = await result<MonthRecord[]>(db.transaction('months').objectStore('months').getAll(ownedBy(userId)))
    const keep = new Set(wanted)
    return records
      .filter((record) => keep.has(record.month))
      .map(({ month, count, envelope }) => ({ month, count, envelope }))
  },

  /** For a full export. */
  async getAllMonths(userId: string): Promise<SealedMonth[]> {
    const db = await openDb()
    const records = await result<MonthRecord[]>(db.transaction('months').objectStore('months').getAll(ownedBy(userId)))
    return records.map(({ month, count, envelope }) => ({ month, count, envelope }))
  },

  async getSettings(userId: string): Promise<Partial<Record<SettingName, Envelope>>> {
    const stored = await vaultDb.getStoredSettings(userId)
    return Object.fromEntries(Object.entries(stored).map(([name, setting]) => [name, setting.envelope]))
  },

  async getStoredSettings(userId: string): Promise<Partial<Record<SettingName, StoredSetting>>> {
    const db = await openDb()
    const records = await result<SettingRecord[]>(
      db.transaction('settings').objectStore('settings').getAll(ownedBy(userId)),
    )
    return Object.fromEntries(
      records.map((record) => [
        record.name,
        // Saved before backups existed: not in the backup yet.
        { envelope: record.envelope, version: record.version ?? 0, pending: record.pending ?? record.version === undefined },
      ]),
    )
  },

  /** One transaction, so the settings can't end up out of step. */
  async putSettings(userId: string, envelopes: Partial<Record<SettingName, Envelope>>, backup: BackupState = {}) {
    const db = await openDb()
    const dbTransaction = db.transaction('settings', 'readwrite')
    const savedAt = new Date().toISOString()
    for (const [name, envelope] of Object.entries(envelopes) as [SettingName, Envelope][]) {
      dbTransaction.objectStore('settings').put({
        userId,
        name,
        envelope,
        savedAt,
        version: backup.versions?.[name] ?? 0,
        pending: backup.pending ?? false,
      } satisfies SettingRecord)
    }
    await committed(dbTransaction)
  },

  async getMeta(userId: string): Promise<VaultMeta | undefined> {
    const db = await openDb()
    return result<VaultMeta | undefined>(db.transaction('meta').objectStore('meta').get(userId))
  },

  /** Rough size of the ciphertext held for a user, in bytes. */
  async size(userId: string): Promise<number> {
    const db = await openDb()
    const dbTransaction = db.transaction(['months', 'settings'])
    const [months, settings] = await Promise.all([
      result<MonthRecord[]>(dbTransaction.objectStore('months').getAll(ownedBy(userId))),
      result<SettingRecord[]>(dbTransaction.objectStore('settings').getAll(ownedBy(userId))),
    ])
    return [...months, ...settings].reduce((total, record) => total + record.envelope.ct.length + record.envelope.iv.length, 0)
  },

  async clear(userId: string) {
    const db = await openDb()
    const dbTransaction = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    dbTransaction.objectStore('months').delete(ownedBy(userId))
    dbTransaction.objectStore('settings').delete(ownedBy(userId))
    dbTransaction.objectStore('meta').delete(userId)
    await committed(dbTransaction)
  },

  /** Keeps only what exists nowhere else: settings changed here and not yet in the backup. */
  async clearSynced(userId: string) {
    const db = await openDb()
    const dbTransaction = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    dbTransaction.objectStore('months').delete(ownedBy(userId))
    dbTransaction.objectStore('meta').delete(userId)
    const cursor = dbTransaction.objectStore('settings').openCursor(ownedBy(userId))
    cursor.onsuccess = () => {
      const at = cursor.result
      if (!at) return
      const record = at.value as SettingRecord
      // The same test as getStoredSettings; the bank's account list is never the customer's own.
      const pending = record.name !== 'accounts' && (record.pending ?? record.version === undefined)
      if (!pending) at.delete()
      at.continue()
    }
    await committed(dbTransaction)
  },

  close() {
    const open = dbPromise
    dbPromise = null
    void open?.then(
      (db) => db.close(),
      () => undefined,
    )
  },
}

/** Ended from elsewhere: whoever cut this device off meant it to keep nothing it doesn't need. */
const CUT_OFF: ReadonlySet<SignOutReason> = new Set(['signed_out_elsewhere', 'password_changed', 'password_reset'])

registerSignOutCleanup(async (userId, reason) => {
  try {
    if (reason === 'account_closed') await vaultDb.clear(userId)
    else if (CUT_OFF.has(reason)) await vaultDb.clearSynced(userId)
    // Signed out here, or the session simply ran out: the sealed copy stays for next time.
  } finally {
    vaultDb.close()
  }
})
