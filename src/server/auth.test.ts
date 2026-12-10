import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createHash } from 'node:crypto'
import { IDLE_SIGN_OUT_MS, SESSION_MAX_MS } from '~/lib/auth'
import { currentSession, hashKey, verifyKey } from './auth.server'
import { memoryLimiter } from './rate-limit.server'
import { limiterContract } from './rate-limit.testing'
import { resetSecretsForTests } from './secret.server'
import { sqliteStore, type UserRecord } from './store.server'

const OLD = 'old-secret-0123456789abcdef-0123456789abcdef'
const NEW = 'new-secret-0123456789abcdef-0123456789abcdef'
const authKey = Buffer.alloc(32, 7).toString('base64')

function useSecrets(current: string, previous = '') {
  process.env.ORORA_VAULT_SECRET = current
  process.env.ORORA_VAULT_PREVIOUS_SECRETS = previous
  resetSecretsForTests()
}

describe('key hashes', () => {
  it('match only the key they were made from, and never contain it', async () => {
    useSecrets(OLD)
    const stored = await hashKey(authKey)
    assert.ok(!stored.includes(authKey))
    assert.deepEqual(await verifyKey(authKey, stored), { ok: true, stale: false })
    assert.equal((await verifyKey(Buffer.alloc(32, 8).toString('base64'), stored)).ok, false)
    assert.notEqual(await hashKey(authKey), stored, 'salted')
  })

  it('still read the older, slower format, and ask to be re-made', async () => {
    useSecrets(OLD)
    const { createHash, createHmac, scryptSync } = await import('node:crypto')
    const id = createHash('sha256').update(OLD).digest('hex').slice(0, 8)
    const salt = Buffer.alloc(16, 3)
    const hash = scryptSync(createHmac('sha256', OLD).update(authKey).digest(), salt, 32, { N: 2 ** 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
    const stored = ['s1', id, salt.toString('base64'), hash.toString('base64')].join('$')
    assert.deepEqual(await verifyKey(authKey, stored), { ok: true, stale: true })
    assert.match(await hashKey(authKey), /^s2\$[0-9a-f]{8}\$12\$/)
  })

  it('keep working through a secret rotation, and ask to be re-made', async () => {
    useSecrets(OLD)
    const stored = await hashKey(authKey)
    useSecrets(NEW, OLD)
    assert.deepEqual(await verifyKey(authKey, stored), { ok: true, stale: true })
    useSecrets(NEW)
    assert.equal((await verifyKey(authKey, stored)).ok, false, 'a secret changed in place breaks old hashes')
  })
})

describe('rate limiter (memory)', () => {
  limiterContract(async () => memoryLimiter())
})

describe('accounts database (SQLite)', () => {
  const wrapped = { iv: 'A'.repeat(16), ct: 'B'.repeat(64) }
  const user = (id: string, email: string): UserRecord => ({
    id,
    email,
    name: 'Test',
    createdAt: 1,
    authHash: 'h',
    kdfSalt: 's',
    kdfIterations: 600_000,
    passwordKey: wrapped,
    recoveryHash: 'r',
    recoveryKey: wrapped,
    demo: false,
    recoverySavedAt: null,
    startedAt: null,
  })

  it('keeps emails unique, on create and on change', async () => {
    const accountStore = await sqliteStore(':memory:')
    assert.equal(await accountStore.insertUser(user('usr_a', 'a@x.test')), true)
    assert.equal(await accountStore.insertUser(user('usr_b', 'a@x.test')), false)
    assert.equal(await accountStore.insertUser(user('usr_b', 'b@x.test')), true)
    assert.equal(await accountStore.updateUser('usr_b', { email: 'a@x.test' }), false)
    assert.equal(await accountStore.updateUser('usr_b', { email: 'c@x.test', passwordKey: { ...wrapped, iv: 'C'.repeat(16) } }), true)
    const updated = await accountStore.userByEmail('c@x.test')
    assert.equal(updated?.id, 'usr_b')
    assert.equal(updated?.passwordKey.iv, 'C'.repeat(16))
    await accountStore.close()
  })

  it('ends sessions selectively, and with the account, naming exactly the ones that ended', async () => {
    const accountStore = await sqliteStore(':memory:')
    await accountStore.insertUser(user('usr_a', 'a@x.test'))
    await accountStore.insertUser(user('usr_b', 'b@x.test'))
    const session = (tokenHash: string, userId: string) => accountStore.insertSession({ tokenHash, userId, deviceKey: 'd', createdAt: 1, expiresAt: 100 })
    for (const token of ['t1', 't2', 't3', 't4']) await session(token, 'usr_a')
    await session('b1', 'usr_b')
    assert.equal(await accountStore.countSessions('usr_a', 50), 4)
    assert.equal(await accountStore.countSessions('usr_a', 100), 0, 'expired ones don’t count')

    assert.deepEqual((await accountStore.deleteSessions('usr_a', 't1')).sort(), ['t2', 't3', 't4'])
    assert.equal((await accountStore.session('t1'))?.userId, 'usr_a')
    assert.deepEqual(await accountStore.deleteSessions('usr_a', 't1'), [], 'nothing more to end')
    await session('t5', 'usr_a')
    assert.deepEqual((await accountStore.deleteSessions('usr_a')).sort(), ['t1', 't5'])

    await session('t6', 'usr_a')
    assert.deepEqual(await accountStore.deleteUser('usr_a'), ['t6'])
    assert.equal(await accountStore.session('t6'), null)
    assert.equal(await accountStore.userById('usr_a'), null)
    assert.equal((await accountStore.session('b1'))?.userId, 'usr_b', 'another account’s sessions stay')
    await accountStore.close()
  })

  describe('session lifetime', () => {
    const token = 'tok-' + 'x'.repeat(40)
    const hash = createHash('sha256').update(token).digest('hex')
    const request = new Request('http://localhost/api/auth/session', { headers: { cookie: `orora_session=${token}` } })
    const now = Date.UTC(2026, 11, 1)
    const minute = 60 * 1000
    const idle = IDLE_SIGN_OUT_MS + 2 * minute

    async function storeWith(createdAt: number, expiresAt: number) {
      const accountStore = await sqliteStore(':memory:')
      await accountStore.insertUser(user('usr_a', 'a@x.test'))
      await accountStore.insertSession({ tokenHash: hash, userId: 'usr_a', deviceKey: 'd', createdAt, expiresAt })
      return accountStore
    }

    it('slides a session in use forward, but not for an open tab checking by itself', async () => {
      const accountStore = await storeWith(now - 10 * minute, now + 5 * minute)
      assert.ok(await currentSession(accountStore, request, now, { extend: false }))
      assert.equal((await accountStore.session(hash))?.expiresAt, now + 5 * minute, 'a background check leaves it as it was')
      assert.ok(await currentSession(accountStore, request, now))
      assert.equal((await accountStore.session(hash))?.expiresAt, now + idle, 'real use slides it forward')
      await accountStore.close()
    })

    it('writes the new expiry at most once a minute', async () => {
      const accountStore = await storeWith(now - 10 * minute, now + idle - 30_000)
      assert.ok(await currentSession(accountStore, request, now))
      assert.equal((await accountStore.session(hash))?.expiresAt, now + idle - 30_000)
      await accountStore.close()
    })

    it('ends a session left idle', async () => {
      const accountStore = await storeWith(now - 30 * minute, now)
      assert.equal(await currentSession(accountStore, request, now), null)
      assert.equal(await accountStore.session(hash), null)
      await accountStore.close()
    })

    it('ends a session 12 hours after sign-in, however busy', async () => {
      const accountStore = await storeWith(now - SESSION_MAX_MS + minute, now + idle)
      assert.ok(await currentSession(accountStore, request, now))
      assert.equal((await accountStore.session(hash))?.expiresAt, now + minute, 'never slides past the limit')
      assert.equal(await currentSession(accountStore, request, now + minute), null)
      await accountStore.close()
    })

    it('brings an older, longer session into line', async () => {
      const accountStore = await storeWith(now - 60 * minute, now + 29 * 24 * 60 * minute)
      assert.ok(await currentSession(accountStore, request, now, { extend: false }))
      assert.equal((await accountStore.session(hash))?.expiresAt, now + idle)
      await accountStore.close()
    })
  })

  it('adds the setup columns to an older database once, counting existing accounts as set up', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orora-store-'))
    const file = join(dir, 'accounts.db')
    try {
      // The users table as the first release made it, with one account in it.
      const { DatabaseSync } = await import('node:sqlite')
      const old = new DatabaseSync(file)
      old.exec(`CREATE TABLE users (
        id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at BIGINT NOT NULL,
        auth_hash TEXT NOT NULL, kdf_salt TEXT NOT NULL, kdf_iterations INTEGER NOT NULL, password_key TEXT NOT NULL,
        recovery_hash TEXT NOT NULL, recovery_key TEXT NOT NULL, demo SMALLINT NOT NULL DEFAULT 0)`)
      old
        .prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)')
        .run('usr_old', 'old@x.test', 'Old', 1_700_000_000_000, 'h', 's', 600_000, JSON.stringify(wrapped), 'r', JSON.stringify(wrapped))
      old.close()

      let accountStore = await sqliteStore(file)
      const existing = await accountStore.userById('usr_old')
      assert.equal(existing?.recoverySavedAt, 1_700_000_000_000, 'an existing account counts its code as saved')
      assert.equal(existing?.startedAt, 1_700_000_000_000, 'and isn’t sent through the welcome')
      assert.equal(existing?.passwordKey.iv, wrapped.iv, 'nothing else changes')

      // A new account starts unset, as real NULLs (not the text "null").
      await accountStore.insertUser(user('usr_new', 'new@x.test'))
      assert.equal((await accountStore.userById('usr_new'))?.recoverySavedAt, null)
      await accountStore.updateUser('usr_new', { recoverySavedAt: 5, startedAt: 6 })
      assert.deepEqual(await accountStore.userById('usr_new').then((found) => [found?.recoverySavedAt, found?.startedAt]), [5, 6])
      await accountStore.updateUser('usr_new', { recoverySavedAt: null })
      assert.equal((await accountStore.userById('usr_new'))?.recoverySavedAt, null)
      assert.equal((await accountStore.userById('usr_new'))?.startedAt, 6, 'only what changed')
      await accountStore.close()

      // Opening it again doesn't backfill a second time.
      accountStore = await sqliteStore(file)
      assert.equal((await accountStore.userById('usr_new'))?.recoverySavedAt, null)
      await accountStore.close()
      const raw = new DatabaseSync(file)
      assert.equal((raw.prepare("SELECT typeof(recovery_saved_at) AS t FROM users WHERE id = 'usr_new'").get() as { t: string }).t, 'null')
      raw.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
