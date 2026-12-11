import type { Connection } from '~/lib/banking/schema'
import type { IdentityStatus } from '~/lib/identity/schema'

// MSW handlers run in the page, so plain memory would be wiped on reload: this lives in localStorage.

/** Missing means never changed, so the account's default applies (./orora.ts). */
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
  /** User id -> the bank's identity check: a status and a reference, never the details sent. */
  identity: Record<string, IdentityStatus>
}

const STORAGE_KEY = 'orora.mock.bank'
/** Before sign-in moved to the server, the mock kept users (with plain-text passwords) here. */
const LEGACY_KEY = 'orora.mock.db'

const empty = (): MockDb => ({ connections: {}, orora: {}, identity: {} })

function load(): MockDb {
  try {
    localStorage.removeItem(LEGACY_KEY)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDb>
      return { connections: parsed.connections ?? {}, orora: parsed.orora ?? {}, identity: parsed.identity ?? {} }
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

function mutate<T>(change: (db: MockDb) => T): T {
  const db = load()
  const result = change(db)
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
      db.connections[userId] = [...list.filter((existing) => existing.id !== connection.id), connection]
    })
    return connection
  },

  deleteConnection(userId: string, connectionId: string) {
    mutate((db) => {
      db.connections[userId] = (db.connections[userId] ?? []).filter((connection) => connection.id !== connectionId)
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

  identity(userId: string): IdentityStatus | undefined {
    return load().identity[userId]
  },

  saveIdentity(userId: string, identity: IdentityStatus) {
    mutate((db) => {
      db.identity[userId] = identity
    })
    return identity
  },

  /** A closed account's bank links and identity check go with it. */
  forgetUser(userId: string) {
    mutate((db) => {
      delete db.connections[userId]
      delete db.orora[userId]
      delete db.identity[userId]
    })
  },
}

/** Forget every bank connection on this device. */
export function resetMockDb() {
  save(empty())
}
