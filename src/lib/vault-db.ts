import type { SignOutReason } from './auth'
import { registerSignOutCleanup } from './session-reset'
import type { Envelope, SealedMonth, SettingName } from './spending/schema'

// IndexedDB is the app's database on the device. Everything in it is sealed in
// this browser with the account's data key (AES-256-GCM, src/lib/crypto), which
// only the account's password or recovery code can unlock, so a copy of this
// database reveals nothing but record counts and dates. The customer's own
// settings are also kept, still sealed, in their account's backup
// (src/lib/spending/backup.ts); each copy here remembers which version of the
// backup it matches. Browser only.

const DB_NAME = 'orora-vault-2'
const DB_VERSION = 1

/** Before end-to-end encryption, records were sealed by the server under a key it held; they can't be opened now. */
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

/** A sealed setting on this device, and where it stands with the account's backup. */
export type StoredSetting = { envelope: Envelope; version: number; pending: boolean }

/** How the settings being written stand with the backup. */
export type BackupState = { versions?: Partial<Record<SettingName, number>>; pending?: boolean }

export type VaultMeta = {
  userId: string
  /** When the bank data was last pulled and sealed. */
  syncedAt: string
  /** The calendar day that sync covered up to. */
  asOf: string
  /** First day of the history held on the device. */
  historyFrom: string
  months: number
  transactions: number
}

export class VaultUnavailableError extends Error {
  constructor() {
    super('This browser is blocking on-device storage, so ORORA can’t keep your data. Try leaving private browsing.')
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

const committed = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })

/** Every compound key that starts with this user id. */
const ownedBy = (userId: string) => IDBKeyRange.bound([userId, ''], [userId, '￿'])

export const vaultDb = {
  /** Swap in a fresh sync atomically: old months go, new months, accounts and meta arrive together. */
  async replaceSync(userId: string, months: SealedMonth[], accounts: Envelope, meta: Omit<VaultMeta, 'userId'>) {
    const db = await openDb()
    const tx = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    const monthStore = tx.objectStore('months')
    monthStore.delete(ownedBy(userId))
    for (const month of months) monthStore.put({ ...month, userId } satisfies MonthRecord)
    tx.objectStore('settings').put({
      userId,
      name: 'accounts',
      envelope: accounts,
      savedAt: meta.syncedAt,
    } satisfies SettingRecord)
    tx.objectStore('meta').put({ ...meta, userId } satisfies VaultMeta)
    await committed(tx)
  },

  async getMonths(userId: string, wanted: string[]): Promise<SealedMonth[]> {
    const db = await openDb()
    const records = await result<MonthRecord[]>(db.transaction('months').objectStore('months').getAll(ownedBy(userId)))
    const keep = new Set(wanted)
    return records
      .filter((r) => keep.has(r.month))
      .map(({ month, count, envelope }) => ({ month, count, envelope }))
  },

  /** Every sealed month held for a user (for a full export). */
  async getAllMonths(userId: string): Promise<SealedMonth[]> {
    const db = await openDb()
    const records = await result<MonthRecord[]>(db.transaction('months').objectStore('months').getAll(ownedBy(userId)))
    return records.map(({ month, count, envelope }) => ({ month, count, envelope }))
  },

  async getSettings(userId: string): Promise<Partial<Record<SettingName, Envelope>>> {
    const stored = await vaultDb.getStoredSettings(userId)
    return Object.fromEntries(Object.entries(stored).map(([name, s]) => [name, s.envelope]))
  },

  async getStoredSettings(userId: string): Promise<Partial<Record<SettingName, StoredSetting>>> {
    const db = await openDb()
    const records = await result<SettingRecord[]>(
      db.transaction('settings').objectStore('settings').getAll(ownedBy(userId)),
    )
    return Object.fromEntries(
      records.map((r) => [
        r.name,
        // Saved before backups existed: not in the backup yet.
        { envelope: r.envelope, version: r.version ?? 0, pending: r.pending ?? r.version === undefined },
      ]),
    )
  },

  /** Write several settings in one transaction, so they can't end up out of step. */
  async putSettings(userId: string, envelopes: Partial<Record<SettingName, Envelope>>, backup: BackupState = {}) {
    const db = await openDb()
    const tx = db.transaction('settings', 'readwrite')
    const savedAt = new Date().toISOString()
    for (const [name, envelope] of Object.entries(envelopes) as [SettingName, Envelope][]) {
      tx.objectStore('settings').put({
        userId,
        name,
        envelope,
        savedAt,
        version: backup.versions?.[name] ?? 0,
        pending: backup.pending ?? false,
      } satisfies SettingRecord)
    }
    await committed(tx)
  },

  async getMeta(userId: string): Promise<VaultMeta | undefined> {
    const db = await openDb()
    return result<VaultMeta | undefined>(db.transaction('meta').objectStore('meta').get(userId))
  },

  /** Rough size of the ciphertext held for a user, in bytes. */
  async size(userId: string): Promise<number> {
    const db = await openDb()
    const tx = db.transaction(['months', 'settings'])
    const [months, settings] = await Promise.all([
      result<MonthRecord[]>(tx.objectStore('months').getAll(ownedBy(userId))),
      result<SettingRecord[]>(tx.objectStore('settings').getAll(ownedBy(userId))),
    ])
    return [...months, ...settings].reduce((total, r) => total + r.envelope.ct.length + r.envelope.iv.length, 0)
  },

  /** Remove everything held for a user on this device. */
  async clear(userId: string) {
    const db = await openDb()
    const tx = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    tx.objectStore('months').delete(ownedBy(userId))
    tx.objectStore('settings').delete(ownedBy(userId))
    tx.objectStore('meta').delete(userId)
    await committed(tx)
  },

  /**
   * Remove what this device holds that's kept elsewhere: the bank's data (the
   * bank sends it again) and settings the backup already has. Settings changed
   * here and not saved to the backup yet stay, still sealed, so nothing that
   * exists only here is lost; they're saved at the next sign-in.
   */
  async clearSynced(userId: string) {
    const db = await openDb()
    const tx = db.transaction(['months', 'settings', 'meta'], 'readwrite')
    tx.objectStore('months').delete(ownedBy(userId))
    tx.objectStore('meta').delete(userId)
    const cursor = tx.objectStore('settings').openCursor(ownedBy(userId))
    cursor.onsuccess = () => {
      const at = cursor.result
      if (!at) return
      const record = at.value as SettingRecord
      // The same test as getStoredSettings; the bank's account list is never the customer's own.
      const pending = record.name !== 'accounts' && (record.pending ?? record.version === undefined)
      if (!pending) at.delete()
      at.continue()
    }
    await committed(tx)
  },

  /** Let go of the database; the next call opens it again. */
  close() {
    const open = dbPromise
    dbPromise = null
    void open?.then(
      (db) => db.close(),
      () => undefined,
    )
  },
}

/** Sessions ended from elsewhere: who cut this device off meant it to keep nothing it doesn't need. */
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
