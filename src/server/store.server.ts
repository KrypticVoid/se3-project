import '@tanstack/react-start/server-only'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { WrappedKey } from '~/lib/crypto/keys'
import { postgresLimiter, RATE_LIMIT_SCHEMA } from './rate-limit.postgres.server'
import type { Limiter } from './rate-limit.server'
import { postgresSessionBus } from './session-bus.postgres.server'
import type { SessionBus } from './session-events.server'

// Postgres with DATABASE_URL, else SQLite at ORORA_DATA_DIR/accounts.db; customer data arrives sealed.

export type UserRecord = {
  id: string
  /** Lower-case, trimmed. */
  email: string
  name: string
  createdAt: number
  /** Slow, peppered hash of the auth key derived from the password (src/server/auth.server.ts). */
  authHash: string
  kdfSalt: string
  kdfIterations: number
  /** The data key, wrapped by the password's wrap key. Useless without the password. */
  passwordKey: WrappedKey
  recoveryHash: string
  /** The data key, wrapped by the recovery code's wrap key. */
  recoveryKey: WrappedKey
  demo: boolean
  /** When the current recovery code was confirmed kept; null until then and after each new code. */
  recoverySavedAt: number | null
  /** When they finished the welcome; null until then. */
  startedAt: number | null
}

export type SessionRecord = {
  /** SHA-256 of the cookie's token: a copy of this table can't be used to sign in. */
  tokenHash: string
  userId: string
  /** Unwraps the data key this device keeps; it exists only for as long as the session does. */
  deviceKey: string
  createdAt: number
  expiresAt: number
}

export type UserChanges = Partial<Omit<UserRecord, 'id' | 'createdAt' | 'demo'>>

/** One sealed setting in an account's backup. */
export type BackupRecord = {
  name: string
  /** Goes up by one with every save. */
  version: number
  /** The sealed envelope, as JSON. Only the customer's data key opens it. */
  envelope: string
  updatedAt: number
}

export type BackupSave = { name: string; baseVersion: number; envelope: string }

export interface AccountStore {
  readonly kind: 'postgres' | 'sqlite'
  /** Rate limits every instance shares (Postgres); null where there's only ever one server (SQLite). */
  readonly sharedLimiter: Limiter | null
  /** Tells every instance when sessions end (Postgres LISTEN/NOTIFY); null with one server (SQLite). */
  readonly sessionBus: SessionBus | null
  userByEmail(email: string): Promise<UserRecord | null>
  userById(id: string): Promise<UserRecord | null>
  /** False when the email is already taken. */
  insertUser(user: UserRecord): Promise<boolean>
  /** False when a new email is already taken. */
  updateUser(id: string, changes: UserChanges): Promise<boolean>
  /** Removes the account and every session it has. Returns the ended sessions' token hashes. */
  deleteUser(id: string): Promise<string[]>
  insertSession(session: SessionRecord): Promise<void>
  session(tokenHash: string): Promise<SessionRecord | null>
  extendSession(tokenHash: string, expiresAt: number): Promise<void>
  deleteSession(tokenHash: string): Promise<void>
  /** Ends every session but `keep`; returns their token hashes so exactly those devices are told. */
  deleteSessions(userId: string, keep?: string): Promise<string[]>
  countSessions(userId: string, now: number): Promise<number>
  deleteExpiredSessions(now: number): Promise<void>
  backups(userId: string): Promise<BackupRecord[]>
  /** All or nothing: each item names the version it replaces (0 at first); on a mismatch, null. */
  saveBackups(userId: string, items: BackupSave[], now: number): Promise<Record<string, number> | null>
  close(): Promise<void>
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    auth_hash TEXT NOT NULL,
    kdf_salt TEXT NOT NULL,
    kdf_iterations INTEGER NOT NULL,
    password_key TEXT NOT NULL,
    recovery_hash TEXT NOT NULL,
    recovery_key TEXT NOT NULL,
    demo SMALLINT NOT NULL DEFAULT 0,
    recovery_saved_at BIGINT,
    started_at BIGINT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_key TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (user_id);
  CREATE TABLE IF NOT EXISTS backups (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    version INTEGER NOT NULL,
    envelope TEXT NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (user_id, name)
  );
`

type Row = Record<string, unknown>
type Value = string | number | null

// Columns added since launch and the value existing rows get; earlier sign-ups count as set up.
const ADDED_USER_COLUMNS = [
  { name: 'recovery_saved_at', type: 'BIGINT', backfill: 'created_at' },
  { name: 'started_at', type: 'BIGINT', backfill: 'created_at' },
] as const

const COLUMNS: Record<keyof UserChanges, string> = {
  email: 'email',
  name: 'name',
  authHash: 'auth_hash',
  kdfSalt: 'kdf_salt',
  kdfIterations: 'kdf_iterations',
  passwordKey: 'password_key',
  recoveryHash: 'recovery_hash',
  recoveryKey: 'recovery_key',
  recoverySavedAt: 'recovery_saved_at',
  startedAt: 'started_at',
}

/** Wrapped keys become JSON text, and null stays SQL NULL (not the text "null"). */
function columnsFor(changes: UserChanges): Record<string, Value> {
  const out: Record<string, Value> = {}
  for (const [key, value] of Object.entries(changes) as [keyof UserChanges, unknown][]) {
    const column = COLUMNS[key]
    if (!column || value === undefined) continue
    out[column] = value === null ? null : typeof value === 'object' ? JSON.stringify(value) : (value as string | number)
  }
  return out
}

/** A nullable BIGINT: Postgres returns a string, SQLite a number, and both NULL as null. */
const timeOrNull = (value: unknown) => (value === null || value === undefined ? null : Number(value))

function userRow(user: UserRecord): Record<string, Value> {
  return { id: user.id, created_at: user.createdAt, demo: user.demo ? 1 : 0, ...columnsFor(user) }
}

// Postgres returns BIGINT as a string, SQLite as a number: Number() covers both.
const toUser = (row: Row): UserRecord => ({
  id: String(row.id),
  email: String(row.email),
  name: String(row.name),
  createdAt: Number(row.created_at),
  authHash: String(row.auth_hash),
  kdfSalt: String(row.kdf_salt),
  kdfIterations: Number(row.kdf_iterations),
  passwordKey: JSON.parse(String(row.password_key)) as WrappedKey,
  recoveryHash: String(row.recovery_hash),
  recoveryKey: JSON.parse(String(row.recovery_key)) as WrappedKey,
  demo: Number(row.demo) === 1,
  recoverySavedAt: timeOrNull(row.recovery_saved_at),
  startedAt: timeOrNull(row.started_at),
})

const toBackup = (row: Row): BackupRecord => ({
  name: String(row.name),
  version: Number(row.version),
  envelope: String(row.envelope),
  updatedAt: Number(row.updated_at),
})

const newVersions = (items: BackupSave[]) => Object.fromEntries(items.map((item) => [item.name, item.baseVersion + 1]))

const toSession = (row: Row): SessionRecord => ({
  tokenHash: String(row.token_hash),
  userId: String(row.user_id),
  deviceKey: String(row.device_key),
  createdAt: Number(row.created_at),
  expiresAt: Number(row.expires_at),
})

/* ------------------------------------------------------------------- SQLite */

export async function sqliteStore(file: string): Promise<AccountStore> {
  const { DatabaseSync } = await import('node:sqlite')
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec(SCHEMA)
  migrateSqlite(db)

  const one = (sql: string, ...params: Value[]) => (db.prepare(sql).get(...params) as Row | undefined) ?? null
  const run = (sql: string, ...params: Value[]) => Number(db.prepare(sql).run(...params).changes)
  const hashes = (sql: string, ...params: Value[]) =>
    (db.prepare(sql).all(...params) as Row[]).map((row) => String(row.token_hash))
  const unique = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/i.test(error.message)

  return {
    kind: 'sqlite',
    sharedLimiter: null,
    sessionBus: null,
    async userByEmail(email) {
      const row = one('SELECT * FROM users WHERE email = ?', email)
      return row && toUser(row)
    },
    async userById(id) {
      const row = one('SELECT * FROM users WHERE id = ?', id)
      return row && toUser(row)
    },
    async insertUser(user) {
      const row = userRow(user)
      const names = Object.keys(row)
      try {
        run(`INSERT INTO users (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, ...Object.values(row))
        return true
      } catch (error) {
        if (unique(error)) return false
        throw error
      }
    },
    async updateUser(id, changes) {
      const row = columnsFor(changes)
      const names = Object.keys(row)
      if (!names.length) return true
      try {
        run(`UPDATE users SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`, ...Object.values(row), id)
        return true
      } catch (error) {
        if (unique(error)) return false
        throw error
      }
    },
    async deleteUser(id) {
      run('DELETE FROM backups WHERE user_id = ?', id)
      const ended = hashes('DELETE FROM sessions WHERE user_id = ? RETURNING token_hash', id)
      run('DELETE FROM users WHERE id = ?', id)
      return ended
    },
    async insertSession(session) {
      run(
        'INSERT INTO sessions (token_hash, user_id, device_key, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
        session.tokenHash,
        session.userId,
        session.deviceKey,
        session.createdAt,
        session.expiresAt,
      )
    },
    async session(tokenHash) {
      const row = one('SELECT * FROM sessions WHERE token_hash = ?', tokenHash)
      return row && toSession(row)
    },
    async extendSession(tokenHash, expiresAt) {
      run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', expiresAt, tokenHash)
    },
    async deleteSession(tokenHash) {
      run('DELETE FROM sessions WHERE token_hash = ?', tokenHash)
    },
    async deleteSessions(userId, keep) {
      return keep
        ? hashes('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ? RETURNING token_hash', userId, keep)
        : hashes('DELETE FROM sessions WHERE user_id = ? RETURNING token_hash', userId)
    },
    async countSessions(userId, now) {
      return Number(one('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?', userId, now)?.n ?? 0)
    },
    async deleteExpiredSessions(now) {
      run('DELETE FROM sessions WHERE expires_at <= ?', now)
    },
    async backups(userId) {
      return (db.prepare('SELECT * FROM backups WHERE user_id = ?').all(userId) as Row[]).map(toBackup)
    },
    async saveBackups(userId, items, now) {
      db.exec('BEGIN IMMEDIATE')
      let committed = false
      try {
        for (const item of items) {
          const saved =
            item.baseVersion === 0
              ? run(
                  'INSERT INTO backups (user_id, name, version, envelope, updated_at) VALUES (?, ?, 1, ?, ?) ON CONFLICT DO NOTHING',
                  userId,
                  item.name,
                  item.envelope,
                  now,
                )
              : run(
                  'UPDATE backups SET version = version + 1, envelope = ?, updated_at = ? WHERE user_id = ? AND name = ? AND version = ?',
                  item.envelope,
                  now,
                  userId,
                  item.name,
                  item.baseVersion,
                )
          if (saved !== 1) return null
        }
        db.exec('COMMIT')
        committed = true
        return newVersions(items)
      } finally {
        if (!committed) db.exec('ROLLBACK')
      }
    },
    async close() {
      db.close()
    },
  }
}

/** One-time migration in one transaction; runs on every start but only acts the first time. */
function migrateSqlite(db: import('node:sqlite').DatabaseSync) {
  const have = new Set((db.prepare('PRAGMA table_info(users)').all() as Row[]).map((row) => String(row.name)))
  const missing = ADDED_USER_COLUMNS.filter((column) => !have.has(column.name))
  if (!missing.length) return
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const column of missing) {
      db.exec(`ALTER TABLE users ADD COLUMN ${column.name} ${column.type}`)
      db.exec(`UPDATE users SET ${column.name} = ${column.backfill}`)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/* ----------------------------------------------------------------- Postgres */

export async function postgresStore(url: string): Promise<AccountStore> {
  const { default: postgres } = await import('postgres')
  // A small pool: one free instance, a handful of requests at a time.
  const sql = postgres(url, { max: 5, idle_timeout: 30, connect_timeout: 15, onnotice: () => {} })
  await sql.unsafe(SCHEMA)
  // Same one-time migration as migrateSqlite, in one transaction so two starting instances can't both backfill.
  await sql.begin(async (dbTransaction) => {
    await dbTransaction`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`
    // Under the same lock: CREATE TABLE IF NOT EXISTS isn't safe when two instances run it at once.
    await dbTransaction.unsafe(RATE_LIMIT_SCHEMA)
    const rows = await dbTransaction`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users'`
    const have = new Set(rows.map((row) => String(row.column_name)))
    for (const column of ADDED_USER_COLUMNS) {
      if (have.has(column.name)) continue
      await dbTransaction.unsafe(`ALTER TABLE users ADD COLUMN ${column.name} ${column.type}`)
      await dbTransaction.unsafe(`UPDATE users SET ${column.name} = ${column.backfill}`)
    }
  })
  const unique = (error: unknown) => (error as { code?: string } | null)?.code === '23505'

  return {
    kind: 'postgres',
    sharedLimiter: postgresLimiter(sql),
    sessionBus: postgresSessionBus(sql),
    async userByEmail(email) {
      const [row] = await sql`SELECT * FROM users WHERE email = ${email}`
      return row ? toUser(row) : null
    },
    async userById(id) {
      const [row] = await sql`SELECT * FROM users WHERE id = ${id}`
      return row ? toUser(row) : null
    },
    async insertUser(user) {
      try {
        await sql`INSERT INTO users ${sql(userRow(user))}`
        return true
      } catch (error) {
        if (unique(error)) return false
        throw error
      }
    },
    async updateUser(id, changes) {
      const row = columnsFor(changes)
      if (!Object.keys(row).length) return true
      try {
        await sql`UPDATE users SET ${sql(row)} WHERE id = ${id}`
        return true
      } catch (error) {
        if (unique(error)) return false
        throw error
      }
    },
    async deleteUser(id) {
      return sql.begin(async (dbTransaction) => {
        await dbTransaction`DELETE FROM backups WHERE user_id = ${id}`
        const ended = await dbTransaction`DELETE FROM sessions WHERE user_id = ${id} RETURNING token_hash`
        await dbTransaction`DELETE FROM users WHERE id = ${id}`
        return ended.map((row) => String(row.token_hash))
      })
    },
    async insertSession(session) {
      await sql`INSERT INTO sessions (token_hash, user_id, device_key, created_at, expires_at)
        VALUES (${session.tokenHash}, ${session.userId}, ${session.deviceKey}, ${session.createdAt}, ${session.expiresAt})`
    },
    async session(tokenHash) {
      const [row] = await sql`SELECT * FROM sessions WHERE token_hash = ${tokenHash}`
      return row ? toSession(row) : null
    },
    async extendSession(tokenHash, expiresAt) {
      await sql`UPDATE sessions SET expires_at = ${expiresAt} WHERE token_hash = ${tokenHash}`
    },
    async deleteSession(tokenHash) {
      await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`
    },
    async deleteSessions(userId, keep) {
      const rows = keep
        ? await sql`DELETE FROM sessions WHERE user_id = ${userId} AND token_hash <> ${keep} RETURNING token_hash`
        : await sql`DELETE FROM sessions WHERE user_id = ${userId} RETURNING token_hash`
      return rows.map((row) => String(row.token_hash))
    },
    async countSessions(userId, now) {
      const [row] = await sql`SELECT COUNT(*) AS n FROM sessions WHERE user_id = ${userId} AND expires_at > ${now}`
      return Number(row?.n ?? 0)
    },
    async deleteExpiredSessions(now) {
      await sql`DELETE FROM sessions WHERE expires_at <= ${now}`
    },
    async backups(userId) {
      return (await sql`SELECT * FROM backups WHERE user_id = ${userId}`).map(toBackup)
    },
    async saveBackups(userId, items, now) {
      const stale = Symbol('stale')
      try {
        return await sql.begin(async (dbTransaction) => {
          for (const item of items) {
            // A save racing this one waits for its row lock, then finds the version moved on.
            const result =
              item.baseVersion === 0
                ? await dbTransaction`INSERT INTO backups (user_id, name, version, envelope, updated_at)
                    VALUES (${userId}, ${item.name}, 1, ${item.envelope}, ${now}) ON CONFLICT DO NOTHING`
                : await dbTransaction`UPDATE backups SET version = version + 1, envelope = ${item.envelope}, updated_at = ${now}
                    WHERE user_id = ${userId} AND name = ${item.name} AND version = ${item.baseVersion}`
            if (result.count !== 1) throw stale
          }
          return newVersions(items)
        })
      } catch (error) {
        if (error === stale) return null
        throw error
      }
    },
    async close() {
      await sql.end({ timeout: 5 })
    },
  }
}

/* ---------------------------------------------------------------- selection */

let pending: Promise<AccountStore> | null = null

/** Where the accounts database is, for the health check (never the connection string). */
export function storeDescription() {
  if (process.env.DATABASE_URL) return 'postgres'
  return `sqlite:${sqlitePath()}`
}

const sqlitePath = () => resolve(process.env.ORORA_DATA_DIR || '.data', 'accounts.db')

/** The accounts database, opened (and its tables created) on first use. */
export function accountStore(): Promise<AccountStore> {
  pending ??= (async () => {
    const url = process.env.DATABASE_URL
    if (url) return postgresStore(url)
    if (process.env.NODE_ENV === 'production') {
      console.warn(
        `[accounts] DATABASE_URL is not set, so accounts are kept in ${sqlitePath()}. ` +
          'That only lasts as long as this disk does: on a host that wipes its disk on restart, every account is lost.',
      )
    }
    return sqliteStore(sqlitePath())
  })().catch((error: unknown) => {
    // Let the next request try again instead of caching the failure.
    pending = null
    throw error
  })
  return pending
}
