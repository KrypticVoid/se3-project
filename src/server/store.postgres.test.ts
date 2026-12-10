import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import postgres from 'postgres'
import { postgresLimiter } from './rate-limit.postgres.server'
import { postgresSessionBus } from './session-bus.postgres.server'
import { limiterContract } from './rate-limit.testing'
import { postgresStore, type AccountStore, type UserRecord } from './store.server'

// Only with ORORA_TEST_DATABASE_URL (setup in src/server/README.md); never the live database.
const url = process.env.ORORA_TEST_DATABASE_URL

/** The tables as the first releases made them, before the setup columns. */
const FIRST_RELEASE_SCHEMA = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at BIGINT NOT NULL,
    auth_hash TEXT NOT NULL, kdf_salt TEXT NOT NULL, kdf_iterations INTEGER NOT NULL, password_key TEXT NOT NULL,
    recovery_hash TEXT NOT NULL, recovery_key TEXT NOT NULL, demo SMALLINT NOT NULL DEFAULT 0
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_key TEXT NOT NULL, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL
  );
  CREATE INDEX sessions_by_user ON sessions (user_id);
  CREATE TABLE backups (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, version INTEGER NOT NULL,
    envelope TEXT NOT NULL, updated_at BIGINT NOT NULL, PRIMARY KEY (user_id, name)
  );
`

const wrapped = { iv: 'A'.repeat(16), ct: 'B'.repeat(64) }
const user = (id: string, email: string): UserRecord => ({
  id,
  email,
  name: 'Test',
  createdAt: 1_750_000_000_000,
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

describe('accounts database (Postgres)', { skip: url ? false : 'set ORORA_TEST_DATABASE_URL to run it' }, () => {
  const run = `orora_test_${process.pid}_${Date.now().toString(36)}`
  const schemas: string[] = []
  const open: AccountStore[] = []
  let admin: postgres.Sql

  /** A fresh, empty schema, and a connection string that works inside it. */
  async function schema(name: string) {
    const full = `${run}_${name}`
    await admin.unsafe(`CREATE SCHEMA ${full}`)
    schemas.push(full)
    const inside = new URL(url!)
    inside.searchParams.set('search_path', full)
    return { name: full, url: inside.toString() }
  }

  async function store(at: string) {
    const accountStore = await postgresStore(at)
    open.push(accountStore)
    return accountStore
  }

  /** A schema holding the first release's tables, with two accounts and their sessions in it. */
  async function firstRelease(name: string) {
    const target = await schema(name)
    const sql = postgres(target.url, { max: 1, onnotice: () => {} })
    try {
      await sql.unsafe(FIRST_RELEASE_SCHEMA)
      for (const [id, createdAt] of [
        ['usr_one', 1_700_000_000_000],
        ['usr_two', 1_710_000_000_000],
      ] as const) {
        await sql`INSERT INTO users (id, email, name, created_at, auth_hash, kdf_salt, kdf_iterations, password_key, recovery_hash, recovery_key)
          VALUES (${id}, ${`${id}@x.test`}, 'Old', ${createdAt}, 'h', 's', 600000, ${JSON.stringify(wrapped)}, 'r', ${JSON.stringify(wrapped)})`
        await sql`INSERT INTO sessions VALUES (${`${id}_t`}, ${id}, 'd', ${createdAt}, ${createdAt + 1_000})`
      }
    } finally {
      await sql.end()
    }
    return target
  }

  const setupColumns = async (name: string) =>
    (
      await admin`SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = ${name} AND column_name IN ('recovery_saved_at', 'started_at') ORDER BY column_name`
    ).map((row) => `${row.column_name} ${row.data_type} ${row.is_nullable === 'YES' ? 'null' : 'not null'}`)

  before(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} })
  })

  after(async () => {
    await Promise.all(open.map((accountStore) => accountStore.close()))
    for (const name of schemas) await admin.unsafe(`DROP SCHEMA IF EXISTS ${name} CASCADE`)
    await admin.end()
  })

  it('adds the setup columns to a first-release database once, counting existing accounts as set up', async () => {
    const target = await firstRelease('upgrade')
    const accountStore = await store(target.url)
    assert.deepEqual(await setupColumns(target.name), ['recovery_saved_at bigint null', 'started_at bigint null'])

    const one = await accountStore.userById('usr_one')
    assert.equal(one?.recoverySavedAt, 1_700_000_000_000, 'an existing account counts its code as saved')
    assert.equal(one?.startedAt, 1_700_000_000_000, 'and isn’t sent through the welcome')
    assert.equal(one?.passwordKey.iv, wrapped.iv, 'nothing else changes')
    assert.deepEqual(await accountStore.userById('usr_two').then((found) => [found?.recoverySavedAt, found?.startedAt]), [1_710_000_000_000, 1_710_000_000_000])
    assert.equal((await accountStore.session('usr_one_t'))?.userId, 'usr_one', 'sessions survive the upgrade')

    // A new account starts unset, as real NULLs, and moves through setup one step at a time.
    assert.equal(await accountStore.insertUser(user('usr_new', 'new@x.test')), true)
    assert.deepEqual(await accountStore.userById('usr_new').then((found) => [found?.recoverySavedAt, found?.startedAt]), [null, null])
    await accountStore.updateUser('usr_new', { recoverySavedAt: 1_750_000_000_005 })
    await accountStore.updateUser('usr_new', { startedAt: 1_750_000_000_006 })
    assert.deepEqual(await accountStore.userById('usr_new').then((found) => [found?.recoverySavedAt, found?.startedAt]), [1_750_000_000_005, 1_750_000_000_006])
    // A replaced recovery code is unsaved again; nothing else moves.
    await accountStore.updateUser('usr_new', { recoveryHash: 'r2', recoverySavedAt: null })
    const replaced = await accountStore.userById('usr_new')
    assert.deepEqual([replaced?.recoveryHash, replaced?.recoverySavedAt, replaced?.startedAt], ['r2', null, 1_750_000_000_006])
    const [raw] = await admin.unsafe(`SELECT recovery_saved_at IS NULL AS unset FROM ${target.name}.users WHERE id = 'usr_new'`)
    assert.equal(raw?.unset, true, 'a real NULL, not the text "null"')
    await accountStore.close()
    open.splice(open.indexOf(accountStore), 1)

    // Opening it again changes nothing: the backfill happened once.
    const again = await store(target.url)
    assert.equal((await again.userById('usr_new'))?.recoverySavedAt, null)
    assert.equal((await again.userById('usr_one'))?.startedAt, 1_700_000_000_000)
    assert.deepEqual(await setupColumns(target.name), ['recovery_saved_at bigint null', 'started_at bigint null'])
  })

  it('upgrades once when two instances start at the same moment', async () => {
    const target = await firstRelease('race')
    const [firstStore, secondStore] = await Promise.all([store(target.url), store(target.url)])
    assert.equal((await firstStore.userById('usr_one'))?.recoverySavedAt, 1_700_000_000_000)
    assert.equal((await secondStore.userById('usr_two'))?.startedAt, 1_710_000_000_000)
    assert.deepEqual(await setupColumns(target.name), ['recovery_saved_at bigint null', 'started_at bigint null'])
  })

  it('creates a new database with the setup columns already there', async () => {
    const target = await schema('fresh')
    const accountStore = await store(target.url)
    assert.deepEqual(await setupColumns(target.name), ['recovery_saved_at bigint null', 'started_at bigint null'])
    await accountStore.insertUser(user('usr_a', 'a@x.test'))
    assert.deepEqual(await accountStore.userById('usr_a').then((found) => [found?.recoverySavedAt, found?.startedAt]), [null, null])
    // A second start on the new tables is a no-op too.
    const again = await store(target.url)
    assert.deepEqual(await again.userById('usr_a').then((found) => [found?.recoverySavedAt, found?.startedAt]), [null, null])
  })

  it('keeps emails unique, on create and on change', async () => {
    const accountStore = await store((await schema('unique')).url)
    assert.equal(await accountStore.insertUser(user('usr_a', 'a@x.test')), true)
    assert.equal(await accountStore.insertUser(user('usr_b', 'a@x.test')), false)
    assert.equal(await accountStore.insertUser(user('usr_b', 'b@x.test')), true)
    assert.equal(await accountStore.updateUser('usr_b', { email: 'a@x.test' }), false)
    assert.equal(await accountStore.updateUser('usr_b', { email: 'c@x.test' }), true)
    assert.equal((await accountStore.userByEmail('c@x.test'))?.id, 'usr_b')
  })

  it('ends sessions selectively, and with the account, naming exactly the ones that ended', async () => {
    const accountStore = await store((await schema('sessions')).url)
    await accountStore.insertUser(user('usr_a', 'a@x.test'))
    await accountStore.insertUser(user('usr_b', 'b@x.test'))
    const session = (tokenHash: string, userId: string) => accountStore.insertSession({ tokenHash, userId, deviceKey: 'd', createdAt: 1, expiresAt: 100 })
    for (const token of ['t1', 't2', 't3', 't4']) await session(token, 'usr_a')
    await session('b1', 'usr_b')
    assert.equal(await accountStore.countSessions('usr_a', 50), 4)
    assert.equal(await accountStore.countSessions('usr_a', 100), 0, 'expired ones don’t count')

    assert.deepEqual((await accountStore.deleteSessions('usr_a', 't1')).sort(), ['t2', 't3', 't4'])
    assert.equal((await accountStore.session('t1'))?.userId, 'usr_a', 'the kept one stays')
    assert.deepEqual(await accountStore.deleteSessions('usr_a', 't1'), [], 'nothing more to end')
    await session('t5', 'usr_a')
    assert.deepEqual((await accountStore.deleteSessions('usr_a')).sort(), ['t1', 't5'])
    assert.deepEqual(await accountStore.deleteSessions('usr_a'), [])

    await session('t6', 'usr_a')
    await session('t7', 'usr_a')
    assert.deepEqual(await accountStore.saveBackups('usr_a', [{ name: 'settings', baseVersion: 0, envelope: '{}' }], 1), { settings: 1 })
    assert.deepEqual((await accountStore.deleteUser('usr_a')).sort(), ['t6', 't7'])
    assert.equal(await accountStore.session('t6'), null)
    assert.equal(await accountStore.userById('usr_a'), null)
    assert.deepEqual(await accountStore.backups('usr_a'), [], 'the sealed backup goes with the account')
    assert.deepEqual(await accountStore.deleteUser('usr_a'), [], 'a second close finds nothing')
    assert.equal((await accountStore.session('b1'))?.userId, 'usr_b', 'another account’s sessions stay')
  })

  it('saves backups all or nothing, refusing a stale version', async () => {
    const accountStore = await store((await schema('backups')).url)
    await accountStore.insertUser(user('usr_a', 'a@x.test'))
    const first = [
      { name: 'budgets', baseVersion: 0, envelope: 'e1' },
      { name: 'goals', baseVersion: 0, envelope: 'e1' },
    ]
    assert.deepEqual(await accountStore.saveBackups('usr_a', first, 1), { budgets: 1, goals: 1 })
    const mixed = [
      { name: 'budgets', baseVersion: 1, envelope: 'e2' },
      { name: 'goals', baseVersion: 0, envelope: 'e2' },
    ]
    assert.equal(await accountStore.saveBackups('usr_a', mixed, 2), null, 'goals moved on, so nothing saves')
    assert.deepEqual((await accountStore.backups('usr_a')).map((backup) => [backup.name, backup.version, backup.envelope]).sort(), [
      ['budgets', 1, 'e1'],
      ['goals', 1, 'e1'],
    ])
  })

  describe('rate limits', () => {
    // Each test gets a schema of its own, so counts never carry over.
    let next = 0
    limiterContract(async () => {
      const accountStore = await store((await schema(`limits_${++next}`)).url)
      assert.ok(accountStore.sharedLimiter)
      return accountStore.sharedLimiter
    })

    it('are shared: two servers on one database let exactly the limit through between them', async () => {
      const target = await schema('limits_shared')
      await store(target.url) // creates the table
      // Two connection pools stand in for two instances of the app.
      const first = postgres(target.url, { max: 4, onnotice: () => {} })
      const second = postgres(target.url, { max: 4, onnotice: () => {} })
      try {
        const firstLimiter = postgresLimiter(first)
        const secondLimiter = postgresLimiter(second)
        const rule = { limit: 10, windowMs: 60_000 }
        const results = await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? firstLimiter : secondLimiter).take('register|198.51.100.7', rule, 1_000)))
        assert.equal(results.filter((wait) => wait === null).length, 10)
        assert.ok(results.every((wait) => wait === null || wait === 60))
        // A third "instance", started later (a deploy), still sees the count.
        assert.equal(await postgresLimiter(first).take('register|198.51.100.7', rule, 2_000), 59)
      } finally {
        await Promise.all([first.end(), second.end()])
      }
    })

    it('measure windows by the database’s clock, so an instance whose clock is off can’t shift them', async (context) => {
      const target = await schema('limits_clock')
      await store(target.url)
      const sql = postgres(target.url, { max: 2, onnotice: () => {} })
      try {
        const rule = { limit: 2, windowMs: 60_000 }
        // One instance's clock runs an hour fast: its hits still open a 60 s window by the database's time.
        const fast = context.mock.method(Date, 'now', () => Date.prototype.getTime.call(new Date()) + 3_600_000)
        assert.equal(await postgresLimiter(sql).take('login|203.0.113.9', rule), null)
        assert.equal(await postgresLimiter(sql).take('login|203.0.113.9', rule), null)
        fast.mock.restore()
        const [row] = await sql`SELECT reset_at - (EXTRACT(EPOCH FROM now()) * 1000)::bigint AS left FROM rate_limits`
        assert.ok(row && Number(row.left) > 0 && Number(row.left) <= 60_000, `window ends in ${row?.left} ms`)
        // Another instance, with the right time, is told to wait at most the window, not an hour more.
        const wait = await postgresLimiter(sql).take('login|203.0.113.9', rule)
        assert.ok(wait !== null && wait >= 1 && wait <= 60, `told to wait ${wait} s`)
        const still = await postgresLimiter(sql).blocked('login|203.0.113.9', rule)
        assert.ok(still !== null && still >= wait - 1 && still <= wait, `still blocked for ${still} s`)
      } finally {
        await sql.end()
      }
    })
  })

  it('tells every instance when sessions end, in parts small enough for NOTIFY', async () => {
    const target = await schema('bus')
    const first = postgres(target.url, { max: 2, onnotice: () => {} })
    const second = postgres(target.url, { max: 2, onnotice: () => {} })
    try {
      const heard: unknown[] = []
      const stop = await postgresSessionBus(second).subscribe((payload) => heard.push(JSON.parse(payload)))
      // 250 hashes: more than one NOTIFY payload holds (8000 bytes).
      const hashes = Array.from({ length: 250 }, (_, i) => i.toString(16).padStart(64, '0'))
      await postgresSessionBus(first).publish({ origin: 'instance-a', reason: 'password_changed', tokenHashes: hashes })
      for (let tries = 0; heard.length < 3 && tries < 50; tries++) await new Promise((resolve) => setTimeout(resolve, 20))
      const parts = heard as { origin: string; reason: string; tokenHashes: string[] }[]
      assert.equal(parts.length, 3)
      assert.ok(parts.every((part) => part.origin === 'instance-a' && part.reason === 'password_changed'))
      assert.deepEqual(
        parts.flatMap((part) => part.tokenHashes),
        hashes,
      )
      await stop()
    } finally {
      await Promise.all([first.end(), second.end()])
    }
  })
})
