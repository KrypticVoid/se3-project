import type { Connection } from '~/lib/banking/schema'

// The mock bank's memory: each customer's links to other banks, and whether
// ORORA Bank itself is linked. MSW handlers run in the page, not the service
// worker, so plain memory would be wiped on every reload; this lives in
// localStorage instead. Accounts and sessions are real and live on the server
// (src/server), not here.

/**
 * A customer's link to ORORA Bank. Missing means "never changed", and the
 * default for their account applies (./orora.ts).
 */
export type OroraLink = {
  linked: boolean
  /** The ORORA accounts brought into the app; null means all of them. */
  linkedAccountIds: string[] | null
  /** When the link was made (the account's creation for a default link). */
  since: string
}

type MockDb = {
  /** User id -> their links to other banks. */
  connections: Record<string, Connection[]>
  /** User id -> their link to ORORA Bank, once they've changed it. */
  orora: Record<string, OroraLink>
}

const STORAGE_KEY = 'orora.mock.bank'
/** Before sign-in moved to the server, the mock kept users (with plain-text passwords) here. */
const LEGACY_KEY = 'orora.mock.db'

const empty = (): MockDb => ({ connections: {}, orora: {} })

function load(): MockDb {
  try {
    localStorage.removeItem(LEGACY_KEY)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDb>
      return { connections: parsed.connections ?? {}, orora: parsed.orora ?? {} }
    }
  } catch {
    // Corrupt or unavailable storage: start empty.
  }
  return empty()
}

function save(db: MockDb) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    // Storage full or blocked (private mode): changes just won't survive a reload.
  }
}

function mutate<T>(fn: (db: MockDb) => T): T {
  const db = load()
  const result = fn(db)
  save(db)
  return result
}

export const mockDb = {
  connections(userId: string): Connection[] {
    return load().connections[userId] ?? []
  },

  saveConnection(userId: string, connection: Connection) {
    mutate((db) => {
      const list = db.connections[userId] ?? []
      db.connections[userId] = [...list.filter((c) => c.id !== connection.id), connection]
    })
    return connection
  },

  deleteConnection(userId: string, connectionId: string) {
    mutate((db) => {
      db.connections[userId] = (db.connections[userId] ?? []).filter((c) => c.id !== connectionId)
    })
  },

  /** The customer's ORORA Bank link as they last set it, if they ever changed it. */
  ororaLink(userId: string): OroraLink | undefined {
    return load().orora[userId]
  },

  saveOroraLink(userId: string, link: OroraLink) {
    mutate((db) => {
      db.orora[userId] = link
    })
    return link
  },

  /** A closed account's bank links go with it. */
  forgetUser(userId: string) {
    mutate((db) => {
      delete db.connections[userId]
      delete db.orora[userId]
    })
  },
}

/** Forget every bank connection on this device. */
export function resetMockDb() {
  save(empty())
}
