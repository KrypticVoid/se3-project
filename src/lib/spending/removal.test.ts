import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { accountLabel, MANUAL_ACCOUNT_ID } from './accounts'
import { buildDashboard, type DashboardInput } from './insights'
import {
  describeSource,
  MAX_HIDDEN,
  pruneHidden,
  statementCounts,
  visibleBank,
  withHidden,
  withOwnRestored,
  withoutHidden,
  withoutHiddenFor,
  withoutOwn,
} from './removal'
import type { Account, Goal, HiddenTransaction, Statement, Transaction } from './schema'

const makeTransaction = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  date: '2026-11-10',
  merchant: id,
  description: '',
  category: 'groceries',
  amount: -10_000,
  accountId: 'acc_cheque',
  ...extra,
})

const statement = (id: string, imported: number): Statement => ({
  id,
  fileName: `${id}.csv`,
  format: 'csv',
  institution: 'Capitec',
  account: { id: 'stmacc_capitec_1234', name: 'Capitec account', kind: 'cheque', mask: '1234', balance: null, institution: 'Capitec', origin: 'statement' },
  from: '2026-10-01',
  to: '2026-10-31',
  imported,
  uploadedAt: '2026-11-01T08:00:00.000Z',
})

const own = (id: string, statementId?: string) =>
  statementId ? makeTransaction(id, { source: 'statement', statementId, accountId: 'stmacc_capitec_1234' }) : makeTransaction(id, { source: 'manual', accountId: MANUAL_ACCOUNT_ID })

const hidden = (id: string, date = '2026-11-10', accountId = 'acc_cheque'): HiddenTransaction => ({ id, accountId, date, hiddenAt: '2026-11-20T10:00:00.000Z' })

describe('removing the customer’s own transactions', () => {
  const manual = [own('m1'), own('s1', 'st_a'), own('s2', 'st_a'), own('s3', 'st_a'), own('t1', 'st_b')]
  const statements = [statement('st_a', 3), statement('st_b', 1)]

  it('takes out a hand-added row and touches no statement', () => {
    const next = withoutOwn(manual, statements, ['m1'])
    assert.deepEqual(
      next.manual.map((transaction) => transaction.id),
      ['s1', 's2', 's3', 't1'],
    )
    assert.deepEqual(next.statements, statements)
    assert.deepEqual(next.removed, { rows: [manual[0]], statements: [] })
  })

  it('recounts a statement from the rows it has left', () => {
    const next = withoutOwn(manual, statements, ['s2'])
    assert.equal(next.statements.find((item) => item.id === 'st_a')?.imported, 2)
    // What Undo needs: the row as stored, and the statement as it was.
    assert.deepEqual(next.removed.rows, [manual[2]])
    assert.deepEqual(next.removed.statements, [statements[0]])
  })

  it('drops a statement once its last row is gone', () => {
    const next = withoutOwn(manual, statements, ['t1'])
    assert.deepEqual(
      next.statements.map((item) => item.id),
      ['st_a'],
    )
    assert.deepEqual(next.removed.statements, [statements[1]])
  })

  it('fixes a count that was already stale', () => {
    const stale = [statement('st_a', 9), statement('st_b', 1)]
    assert.equal(withoutOwn(manual, stale, ['s1']).statements.find((item) => item.id === 'st_a')?.imported, 2)
  })

  it('ignores ids it doesn’t hold', () => {
    const next = withoutOwn(manual, statements, ['bank_row'])
    assert.deepEqual(next.manual, manual)
    assert.deepEqual(next.removed, { rows: [], statements: [] })
  })

  it('puts rows back exactly as they were, statement and all', () => {
    const after = withoutOwn(manual, statements, ['s1', 't1'])
    const back = withOwnRestored(after.manual, after.statements, after.removed)
    const restored = back.manual.find((transaction) => transaction.id === 's1')
    // Still an imported row from the same statement: not turned into a hand-added one.
    assert.equal(restored?.source, 'statement')
    assert.equal(restored?.statementId, 'st_a')
    assert.deepEqual(
      back.manual.map((transaction) => transaction.id).sort(),
      manual.map((transaction) => transaction.id).sort(),
    )
    assert.deepEqual(
      back.statements.map((item) => [item.id, item.imported]).sort(),
      [
        ['st_a', 3],
        ['st_b', 1],
      ],
    )
  })

  it('changes nothing more when Undo runs twice', () => {
    const after = withoutOwn(manual, statements, ['s1'])
    const once = withOwnRestored(after.manual, after.statements, after.removed)
    assert.deepEqual(withOwnRestored(once.manual, once.statements, after.removed), once)
  })

  it('counts rows per statement', () => {
    assert.deepEqual([...statementCounts(manual)], [
      ['st_a', 3],
      ['st_b', 1],
    ])
  })
})

describe('removing bank transactions', () => {
  const bank = [makeTransaction('b1'), makeTransaction('b2'), makeTransaction('b3', { source: 'bank' })]

  it('keeps removed bank rows out, and never the customer’s own', () => {
    const list = [...bank, own('b2-lookalike'), { ...own('m1'), id: 'b1' }]
    const seen = visibleBank(list, [hidden('b1'), hidden('b3')])
    assert.deepEqual(
      seen.map((transaction) => `${transaction.id}:${transaction.source ?? 'bank'}`),
      ['b2:bank', 'b2-lookalike:manual', 'b1:manual'],
    )
  })

  it('returns the same list when nothing is removed', () => {
    assert.equal(visibleBank(bank, []), bank)
  })

  it('adds removals once, replacing a repeat', () => {
    const once = withHidden([], [bank[0]!], '2026-11-20T10:00:00.000Z', '2025-12-01')
    const twice = withHidden(once, [bank[0]!, bank[1]!], '2026-11-21T10:00:00.000Z', '2025-12-01')
    assert.deepEqual(
      twice.map((item) => [item.id, item.hiddenAt]),
      [
        ['b1', '2026-11-21T10:00:00.000Z'],
        ['b2', '2026-11-21T10:00:00.000Z'],
      ],
    )
    assert.equal(twice[0]?.accountId, 'acc_cheque')
  })

  it('forgets what the bank no longer serves, and keeps the newest when full', () => {
    assert.deepEqual(
      pruneHidden([hidden('old', '2025-11-30'), hidden('new', '2025-12-01')], '2025-12-01').map((item) => item.id),
      ['new'],
    )
    const many = Array.from({ length: MAX_HIDDEN + 3 }, (_, i) => hidden(`h${i}`))
    const kept = pruneHidden(many, '2025-12-01')
    assert.equal(kept.length, MAX_HIDDEN)
    assert.equal(kept[0]?.id, 'h3')
    assert.equal(kept.at(-1)?.id, `h${MAX_HIDDEN + 2}`)
  })

  it('brings rows back by id, or every removal on accounts that stopped syncing', () => {
    const list = [hidden('a', '2026-11-01', 'acc_cheque'), hidden('b', '2026-11-02', 'acc_card'), hidden('c', '2026-11-03', 'acc_card')]
    assert.deepEqual(
      withoutHidden(list, ['b']).map((item) => item.id),
      ['a', 'c'],
    )
    assert.deepEqual(
      withoutHiddenFor(list, ['acc_card']).map((item) => item.id),
      ['a'],
    )
  })
})

describe('where a transaction came from', () => {
  const accounts: Account[] = [
    { id: 'acc_cheque', name: 'Everyday cheque', kind: 'cheque', mask: '2411', balance: 100, institution: 'ORORA', origin: 'orora' },
    { id: 'ext_cc', name: 'FNB credit card', kind: 'credit', mask: '8749', balance: -100, institution: 'FNB', origin: 'connected' },
  ]
  const statements = [statement('st_a', 2)]

  it('says added by you, imported from the file, or which bank and account', () => {
    assert.equal(describeSource(own('m1'), accounts, statements).label, 'Added by you')
    assert.equal(describeSource(own('s1', 'st_a'), accounts, statements).label, 'Imported from st_a.csv')
    const orora = describeSource(makeTransaction('b1'), accounts, statements)
    assert.equal(orora.label, 'From ORORA Bank · Everyday cheque ·· 2411')
    assert.ok(orora.kind === 'bank' && orora.bank === 'ORORA Bank')
    assert.equal(describeSource(makeTransaction('b2', { accountId: 'ext_cc' }), accounts, statements).label, 'From FNB · FNB credit card ·· 8749')
  })

  it('still reads sensibly when the statement or account is gone', () => {
    assert.equal(describeSource(own('s9', 'st_gone'), accounts, statements).label, 'Imported from a statement')
    const lost = describeSource(makeTransaction('b9', { accountId: 'acc_gone' }), accounts, statements)
    assert.equal(lost.label, 'From your bank')
    assert.ok(lost.kind === 'bank' && lost.account === null)
  })

  it('names accounts for the list: cash, a real account, or one that was removed', () => {
    assert.equal(accountLabel(MANUAL_ACCOUNT_ID, accounts), 'Cash or other')
    assert.equal(accountLabel('acc_cheque', accounts), 'Everyday cheque ·· 2411')
    assert.equal(accountLabel('acc_gone', accounts), 'Removed account')
  })
})

describe('the dashboard after removals', () => {
  const goals: Goal[] = [{ id: 'g_card', name: 'Card', kind: 'debt', target: 200_000, startAmount: 0, accountId: 'acc_card', createdAt: '2026-11-01' }]
  const input = (transactions: Transaction[], extra: Partial<DashboardInput> = {}): DashboardInput => ({
    period: 'this-month',
    asOf: '2026-11-20',
    historyFrom: '2025-12-01',
    transactions,
    budgets: [{ id: 'b_food', name: '', category: 'groceries', limit: 50_000, period: { kind: 'monthly' } }],
    goals,
    overrides: {},
    accounts: [],
    ...extra,
  })

  it('is empty with nothing at all, and not when there’s anything in any period', () => {
    assert.equal(buildDashboard(input([])).empty, true)
    const old = buildDashboard(input([makeTransaction('march', { date: '2026-03-02' })]))
    assert.equal(old.empty, false)
    assert.equal(old.transactions.length, 0, 'a quiet period, not an empty dashboard')
  })

  it('passes the removed list through for Accounts', () => {
    assert.deepEqual(buildDashboard(input([], { hidden: [hidden('b1')] })).hidden, [hidden('b1')])
    assert.deepEqual(buildDashboard(input([])).hidden, [])
  })

  it('takes a removed statement row out of totals, budgets and goals', () => {
    const rows = [
      own('s1', 'st_a'),
      { ...own('s2', 'st_a'), amount: -4_000 },
      makeTransaction('card', { accountId: 'acc_card', category: 'shopping', amount: -7_000, date: '2026-11-12', source: 'statement', statementId: 'st_a' }),
    ]
    const before = buildDashboard(input(rows))
    const after = buildDashboard(input(withoutOwn(rows, [statement('st_a', 3)], ['s1', 'card']).manual))
    assert.equal(before.totals.spent.current - after.totals.spent.current, 10_000 + 7_000)
    assert.equal(before.budgets.rows[0]!.spent - after.budgets.rows[0]!.spent, 10_000)
    // The debt goal followed the card: with its row gone, it's back to where it started.
    assert.equal(before.goals[0]!.current - after.goals[0]!.current, 7_000)
  })
})
