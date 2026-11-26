import type { User } from '~/lib/auth'
import type { Connection } from '~/lib/banking/schema'
import { DEMO_CREDENTIALS } from './fixtures'

// MSW handlers run in the page, not the service worker, so plain memory would be
// wiped on every reload. The fake database lives in localStorage instead, which
// keeps registered users, sessions and bank connections across reloads.
// Clear it with resetMockDb().

/** Mock only: passwords are stored in plain text. Never copy this into a real backend. */
type MockUser = User & { password: string }

type MockDb = {
  users: MockUser[]
  /** Session token -> user id. */
  sessions: Record<string, string>
  /** User id -> their links to other banks. */
  connections: Record<string, Connection[]>
}

const STORAGE_KEY = 'orora.mock.db'

function seed(): MockDb {
  return {
    users: [
      {
        id: 'usr_demo',
        name: DEMO_CREDENTIALS.name,
        email: DEMO_CREDENTIALS.email,
        password: DEMO_CREDENTIALS.password,
        createdAt: '2026-01-15T09:00:00.000Z',
      },
    ],
    sessions: {},
    connections: {},
  }
}

function load(): MockDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const db = JSON.parse(raw) as Partial<MockDb>
      // Databases saved before connections existed are upgraded in place.
      return { users: db.users ?? seed().users, sessions: db.sessions ?? {}, connections: db.connections ?? {} }
    }
  } catch {
    // Corrupt or unavailable storage: fall back to a fresh seed.
  }
  return seed()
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

const normalizeEmail = (email: string) => email.trim().toLowerCase()

export function toPublicUser({ password: _password, ...user }: MockUser): User {
  return user
}

export const mockDb = {
  findUserByEmail(email: string) {
    const wanted = normalizeEmail(email)
    return load().users.find((u) => u.email === wanted)
  },

  findUserByToken(token: string) {
    const db = load()
    const userId = db.sessions[token]
    return userId ? db.users.find((u) => u.id === userId) : undefined
  },

  createUser(input: { name: string; email: string; password: string }) {
    return mutate((db) => {
      const user: MockUser = {
        id: `usr_${crypto.randomUUID().slice(0, 8)}`,
        name: input.name.trim(),
        email: normalizeEmail(input.email),
        password: input.password,
        createdAt: new Date().toISOString(),
      }
      db.users.push(user)
      return user
    })
  },

  createSession(userId: string) {
    return mutate((db) => {
      const token = crypto.randomUUID()
      db.sessions[token] = userId
      return token
    })
  },

  deleteSession(token: string) {
    mutate((db) => {
      delete db.sessions[token]
    })
  },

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
}

/** Wipe registered users, sessions and connections, back to just the demo account. */
export function resetMockDb() {
  save(seed())
}
