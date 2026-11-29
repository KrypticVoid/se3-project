import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hashKey, verifyKey } from './auth.server'
import { createLimiter } from './rate-limit.server'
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
    const s1 = ['s1', id, salt.toString('base64'), hash.toString('base64')].join('$')
    assert.deepEqual(await verifyKey(authKey, s1), { ok: true, stale: true })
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

describe('rate limiter', () => {
  it('blocks after the limit until the window passes', () => {
    const limiter = createLimiter()
    const rule = { limit: 2, windowMs: 1_000 }
    assert.equal(limiter.take('k', rule, 0), null)
    assert.equal(limiter.take('k', rule, 10), null)
    assert.equal(limiter.take('k', rule, 20), 1)
    assert.equal(limiter.take('k', rule, 1_000), null, 'a new window')
  })

  it('counts only failures where asked, and forgets them on success', () => {
    const limiter = createLimiter()
    const rule = { limit: 2, windowMs: 60_000 }
    limiter.fail('a', rule, 0)
    assert.equal(limiter.blocked('a', rule, 1), null)
    limiter.fail('a', rule, 2)
    assert.equal(limiter.blocked('a', rule, 3), 60)
    limiter.clear('a')
    assert.equal(limiter.blocked('a', rule, 4), null)
  })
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
  })

  it('keeps emails unique, on create and on change', async () => {
    const s = await sqliteStore(':memory:')
    assert.equal(await s.insertUser(user('usr_a', 'a@x.test')), true)
    assert.equal(await s.insertUser(user('usr_b', 'a@x.test')), false)
    assert.equal(await s.insertUser(user('usr_b', 'b@x.test')), true)
    assert.equal(await s.updateUser('usr_b', { email: 'a@x.test' }), false)
    assert.equal(await s.updateUser('usr_b', { email: 'c@x.test', passwordKey: { ...wrapped, iv: 'C'.repeat(16) } }), true)
    const b = await s.userByEmail('c@x.test')
    assert.equal(b?.id, 'usr_b')
    assert.equal(b?.passwordKey.iv, 'C'.repeat(16))
    await s.close()
  })

  it('ends sessions selectively, and with the account', async () => {
    const s = await sqliteStore(':memory:')
    await s.insertUser(user('usr_a', 'a@x.test'))
    for (const t of ['t1', 't2', 't3']) await s.insertSession({ tokenHash: t, userId: 'usr_a', deviceKey: 'd', createdAt: 1, expiresAt: 100 })
    assert.equal(await s.countSessions('usr_a', 50), 3)
    assert.equal(await s.countSessions('usr_a', 100), 0, 'expired ones don’t count')
    assert.equal(await s.deleteSessions('usr_a', 't1'), 2)
    assert.equal((await s.session('t1'))?.userId, 'usr_a')
    await s.deleteUser('usr_a')
    assert.equal(await s.session('t1'), null)
    assert.equal(await s.userById('usr_a'), null)
    await s.close()
  })
})
