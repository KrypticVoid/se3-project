import type { Connection } from '~/lib/banking/schema'

// The mock bank's memory: each customer's links to other banks. MSW handlers
// run in the page, not the service worker, so plain memory would be wiped on
// every reload; this lives in localStorage instead. Accounts and sessions are
// real and live on the server (src/server), not here.

type MockDb = {
  /** User id -> their links to other banks. */
  connections: Record<string, Connection[]>
}

const STORAGE_KEY = 'orora.mock.bank'
/** Before sign-in moved to the server, the mock kept users (with plain-text passwords) here. */
const LEGACY_KEY = 'orora.mock.db'

function load(): MockDb {
  try {
    localStorage.removeItem(LEGACY_KEY)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { connections: (JSON.parse(raw) as Partial<MockDb>).connections ?? {} }
  } catch {
    // Corrupt or unavailable storage: start empty.
  }
  return { connections: {} }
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

  /** A closed account's bank links go with it. */
  forgetUser(userId: string) {
    mutate((db) => {
      delete db.connections[userId]
    })
  },
}

/** Forget every bank connection on this device. */
export function resetMockDb() {
  save({ connections: {} })
}
