import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MANUAL_ACCOUNT_ID } from '~/lib/spending/accounts'
import { buildDashboard, type BudgetRow } from '~/lib/spending/insights'
import { transactionSchema, type Account, type Goal } from '~/lib/spending/schema'
import type { MerchantHint } from '~/lib/spending/classify'
import {
  answerTrail,
  buildLink,
  buildTransaction,
  categoryFor,
  defaultAccountId,
  effectsOf,
  flowContext,
  initialDraft,
  invalidStepOf,
  isDirty,
  linkEffects,
  pathFor,
  pickFromHistory,
  QUICK_ADD_KINDS,
  reviewSummary,
  startStep,
  stepAfter,
  stepBefore,
  summarize,
  typeMerchant,
  validateAll,
  validateStep,
  withValidAccount,
  type FlowContext,
  type QuickAddDraft,
} from './quick-add-flow'

const TODAY = '2026-11-20'

/** Intl spaces money and dates with non-breaking spaces; compare them as plain ones. */
const plain = (text: string | undefined) => text?.replace(/[\u00a0\u202f]/g, ' ')

const account = (id: string, kind: Account['kind'], origin: Account['origin'] = 'orora'): Account => ({
  id,
  name: id === 'acc_cheque' ? 'Everyday cheque' : id === 'acc_card' ? 'Credit card' : 'Statement',
  kind,
  mask: id === 'acc_cheque' ? '2411' : '8749',
  balance: origin === 'statement' ? null : 0,
  institution: 'ORORA',
  origin,
})
const cheque = account('acc_cheque', 'cheque')
const card = account('acc_card', 'credit')
const statement = account('acc_stmt', 'cheque', 'statement')

const holiday: Goal = { id: 'g_holiday', name: 'Holiday fund', kind: 'save', target: 1_000_000, startAmount: 0, createdAt: '2026-11-01' }
const carLoan: Goal = { id: 'g_car', name: 'Car loan', kind: 'debt', target: 5_000_000, startAmount: 0, createdAt: '2026-11-01' }

const dateNights = { id: 'b_dates', name: 'Date nights' } as BudgetRow

const woolworths: MerchantHint = { merchant: 'Woolworths', category: 'groceries', count: 12, lastAmount: 45_050 }

function ctx(extra: Partial<FlowContext> = {}): FlowContext {
  return {
    payable: [cheque, card],
    savingsGoals: [],
    debtGoals: [],
    customBudgets: [],
    merchantIndex: [],
    today: TODAY,
    historyFrom: '2025-11-01',
    goals: [...(extra.savingsGoals ?? []), ...(extra.debtGoals ?? [])],
    transactions: [],
    accounts: [cheque, card],
    ...extra,
  }
}

function draft(c: FlowContext, extra: Partial<QuickAddDraft> = {}): QuickAddDraft {
  return { ...initialDraft({}, c), ...extra }
}

describe('QUICK_ADD_KINDS', () => {
  it('lists every kind once, in the order offered', () => {
    assert.deepEqual(
      QUICK_ADD_KINDS.map((k) => k.id),
      ['spent', 'received', 'saved', 'debt'],
    )
  })
})

describe('accounts', () => {
  it('prefers a payable cheque account and never a statement one', () => {
    assert.equal(defaultAccountId([card, cheque]), 'acc_cheque')
    assert.equal(defaultAccountId([card]), 'acc_card')
    assert.equal(defaultAccountId([]), MANUAL_ACCOUNT_ID)
    const c = flowContext({ accounts: [statement, card], goals: [], budgets: { rows: [] } as never, merchantIndex: [] }, undefined, TODAY)
    assert.deepEqual(
      c.payable.map((a) => a.id),
      ['acc_card'],
    )
    assert.equal(defaultAccountId(c.payable), 'acc_card')
  })

  it('falls back to the default when the chosen account is gone', () => {
    const c = ctx()
    assert.equal(withValidAccount(draft(c, { accountId: 'acc_stmt' }), c).accountId, 'acc_cheque')
    assert.equal(withValidAccount(draft(c, { accountId: 'acc_card' }), c).accountId, 'acc_card')
  })
})

describe('initialDraft and startStep', () => {
  it('opens on the kind question unless an entry point chose one', () => {
    const c = ctx({ savingsGoals: [holiday], debtGoals: [carLoan] })
    const open = (preset: Parameters<typeof initialDraft>[0]) => startStep(preset, initialDraft(preset, c), c)
    assert.equal(open({}), 'kind')
    assert.equal(open({ kind: 'spent' }), 'amount')
    // Saved and debt ask which goal before the amount.
    assert.equal(open({ kind: 'debt' }), 'goal')
    assert.equal(open({ goalId: 'g_holiday' }), 'goal')
    assert.equal(open({ kind: 'saved', goalId: 'g_holiday', direction: 'toward' }), 'amount')
  })

  it('takes the kind from a preset goal and dates it today', () => {
    const c = ctx({ savingsGoals: [holiday], debtGoals: [carLoan] })
    const d = initialDraft({ goalId: 'g_car' }, c)
    assert.equal(d.kind, 'debt')
    assert.equal(d.goalId, 'g_car')
    assert.equal(d.direction, 'toward')
    assert.equal(d.date, TODAY)
    assert.equal(d.accountId, 'acc_cheque')
    assert.equal(initialDraft({}, c).kind, 'spent')
    assert.equal(isDirty(d), false)
    assert.equal(isDirty({ ...d, amountText: '5' }), true)
  })
})

describe('pathFor', () => {
  it('asks everything for a spend with no hint', () => {
    const c = ctx()
    assert.deepEqual(pathFor(draft(c), c), ['kind', 'amount', 'where', 'category', 'details', 'review'])
  })

  it('skips the category when one keyword or the customer’s history is sure', () => {
    const c = ctx({ merchantIndex: [woolworths] })
    assert.equal(categoryFor(draft(c, { merchant: 'woolworths food' }), ctx()).confident, true)
    assert.deepEqual(pathFor(draft(c, { merchant: 'woolworths food' }), ctx()), ['kind', 'amount', 'where', 'details', 'review'])
    const picked = draft(c, pickFromHistory(woolworths, { amountText: '' }))
    assert.equal(picked.pickedCategory, 'groceries')
    assert.equal(picked.amountText, '450,50')
    assert.ok(!pathFor(picked, c).includes('category'))
    // A typed amount isn't replaced by the last one.
    assert.equal(pickFromHistory(woolworths, { amountText: '99' }).amountText, undefined)
  })

  it('asks the category when the customer tapped it, and again after they edit a history pick', () => {
    const c = ctx({ merchantIndex: [woolworths] })
    const tapped = draft(c, { merchant: 'xyz', pickedCategory: 'other' })
    assert.ok(pathFor(tapped, c).includes('category'))
    const picked = draft(c, pickFromHistory(woolworths, { amountText: '1' }))
    const edited = { ...picked, ...typeMerchant('Corner shop', picked) }
    assert.equal(edited.pickedCategory, null)
    assert.ok(pathFor(edited, c).includes('category'))
  })

  it('skips the details with one payable account and nothing to assign; statement accounts never count', () => {
    const c = flowContext(
      { accounts: [cheque, statement], goals: [], budgets: { rows: [] } as never, merchantIndex: [] },
      undefined,
      TODAY,
    )
    assert.deepEqual(pathFor(draft(c), c), ['kind', 'amount', 'where', 'category', 'review'])
    assert.deepEqual(pathFor(draft(c, { kind: 'received' }), c), ['kind', 'amount', 'where', 'review'])
    // A custom budget to assign brings the details back for a spend.
    const withBudget = { ...c, customBudgets: [dateNights] }
    assert.ok(pathFor(draft(withBudget), withBudget).includes('details'))
  })

  it('asks a single-account customer the details of money in when a savings goal could take it', () => {
    const c = ctx({ payable: [cheque], savingsGoals: [holiday] })
    assert.deepEqual(pathFor(draft(c, { kind: 'received' }), c), ['kind', 'amount', 'where', 'details', 'review'])
  })

  it('asks saved and debt which goal first, unless the entry point brought one', () => {
    const c = ctx({ savingsGoals: [holiday], debtGoals: [carLoan] })
    assert.deepEqual(pathFor(draft(c, { kind: 'saved' }), c), ['kind', 'goal', 'amount', 'review'])
    const preset = { kind: 'saved' as const, goalId: 'g_holiday', direction: 'toward' as const }
    assert.deepEqual(pathFor(initialDraft(preset, c), c, preset), ['kind', 'amount', 'review'])
    // Switching kind away from the preset goal brings the question back.
    assert.deepEqual(pathFor({ ...initialDraft(preset, c), kind: 'debt' }, c, preset), ['kind', 'goal', 'amount', 'review'])
  })

  it('steps by the kind’s order, even from a step that was skipped', () => {
    const path = ['kind', 'amount', 'where', 'details', 'review'] as const
    assert.equal(stepAfter('where', path, 'spent'), 'details')
    assert.equal(stepAfter('category', path, 'spent'), 'details')
    assert.equal(stepBefore('category', path, 'spent'), 'where')
    assert.equal(stepBefore('kind', path, 'spent'), null)
    assert.equal(stepAfter('details', path, 'spent'), 'review')
    const saved = ['kind', 'goal', 'link', 'amount', 'review'] as const
    assert.equal(stepAfter('goal', saved, 'saved'), 'link')
    assert.equal(stepAfter('link', saved, 'saved'), 'amount')
    assert.equal(stepBefore('amount', saved, 'saved'), 'link')
    // The date, opened from the review, goes back there.
    assert.equal(stepAfter('details', saved, 'saved'), 'review')
  })
})

describe('validateStep', () => {
  const c = ctx()

  it('checks the amount', () => {
    assert.ok(validateStep('amount', draft(c, { amountText: '' }), c).amount)
    assert.ok(validateStep('amount', draft(c, { amountText: '0' }), c).amount)
    assert.deepEqual(validateStep('amount', draft(c, { amountText: '99,95' }), c), {})
    // Thousands marks are read as such (lib/money parseMoneyInput), so this is R 1 234,56.
    assert.deepEqual(validateStep('amount', draft(c, { amountText: '1,234.56' }), c), {})
    assert.match(validateStep('amount', draft(c, { amountText: '100000001' }), c).amount ?? '', /more than one transaction/)
  })

  it('keeps the merchant to what the schema stores', () => {
    assert.ok(validateStep('where', draft(c, { merchant: 'x'.repeat(81) }), c).merchant)
    assert.deepEqual(validateStep('where', draft(c, { merchant: 'x'.repeat(80) }), c), {})
  })

  it('needs a category for a spend and a goal for saved or debt', () => {
    assert.equal(validateStep('category', draft(c, { merchant: '' }), c).category, 'Pick a category')
    assert.deepEqual(validateStep('category', draft(c, { merchant: 'Checkers' }), c), {})
    assert.equal(validateStep('goal', draft(c, { kind: 'saved' }), c).goal, 'Choose a goal first')
  })

  it('checks the date against today and the history on this device, and the account', () => {
    assert.match(validateStep('details', draft(c, { date: '2026-11-21' }), c).date ?? '', /future/)
    assert.match(validateStep('details', draft(c, { date: '2025-10-31' }), c).date ?? '', /from 0?1 Nov 2025 on/)
    assert.deepEqual(validateStep('details', draft(c, { date: '2025-11-01' }), c), {})
    assert.ok(validateStep('details', draft(c, { date: '' }), c).date)
    assert.ok(validateStep('details', draft(c, { accountId: 'acc_stmt' }), c).account)
    assert.ok(validateStep('details', draft(c, { accountId: MANUAL_ACCOUNT_ID }), c).account)
    const cash = ctx({ payable: [] })
    assert.deepEqual(validateStep('details', draft(cash), cash), {})
    assert.ok(validateStep('details', draft(c, { note: 'n'.repeat(121) }), c).note)
  })

  it('finds the first step with a problem across the whole kind', () => {
    assert.equal(validateAll(draft(c), c)?.step, 'amount')
    assert.equal(validateAll(draft(c, { amountText: '50' }), c)?.step, 'category')
    assert.equal(validateAll(draft(c, { amountText: '50', merchant: 'Checkers', date: '2030-01-01' }), c)?.step, 'details')
    assert.equal(validateAll(draft(c, { amountText: '50', merchant: 'Checkers' }), c), null)
    assert.equal(validateAll(draft(c, { kind: 'received', amountText: '50' }), c), null)
  })
})

describe('buildTransaction', () => {
  const c = ctx({ savingsGoals: [holiday], debtGoals: [carLoan], customBudgets: [dateNights] })
  const valid = (t: ReturnType<typeof buildTransaction>) => {
    assert.ok(t)
    assert.ok(transactionSchema.safeParse({ ...t, id: 'man_1' }).success)
    return t
  }

  it('makes a spend negative, named after its category when no merchant is given', () => {
    const t = valid(buildTransaction(draft(c, { amountText: '250', pickedCategory: 'dining' }), c))
    assert.equal(t.amount, -25_000)
    assert.equal(t.merchant, 'Eating out')
    assert.equal(t.category, 'dining')
    assert.equal(t.description, '')
    assert.equal(t.accountId, 'acc_cheque')
    assert.equal(t.source, 'manual')
    assert.equal('budgetId' in t, false)
    const assigned = valid(buildTransaction(draft(c, { amountText: '250', merchant: ' Nando’s ', pickedCategory: 'dining', budgetId: 'b_dates', note: ' Anniversary ' }), c))
    assert.equal(assigned.budgetId, 'b_dates')
    assert.equal(assigned.merchant, 'Nando’s')
    assert.equal(assigned.description, 'Anniversary')
    assert.equal(buildTransaction(draft(c, { amountText: '250' }), c), null)
  })

  it('makes money in positive income, towards a goal when chosen', () => {
    const t = valid(buildTransaction(draft(c, { kind: 'received', amountText: '1000' }), c))
    assert.deepEqual([t.amount, t.category, t.merchant, t.description, 'goalId' in t], [100_000, 'income', 'Money in', '', false])
    const toward = valid(buildTransaction(draft(c, { kind: 'received', amountText: '1000', merchant: 'Salary', incomeGoalId: 'g_holiday' }), c))
    assert.equal(toward.goalId, 'g_holiday')
    assert.equal(toward.description, 'Towards Holiday fund')
    assert.equal(plain(summarize(toward, 'Holiday fund')), 'Added R 1 000,00 from Salary, towards Holiday fund')
    const noted = valid(buildTransaction(draft(c, { kind: 'received', amountText: '1000', incomeGoalId: 'g_holiday', note: 'Bonus' }), c))
    assert.equal(noted.description, 'Bonus')
    assert.equal(noted.goalId, 'g_holiday')
  })

  it('moves savings and debt goals in both directions', () => {
    const into = valid(buildTransaction(draft(c, { kind: 'saved', amountText: '500', goalId: 'g_holiday' }), c))
    assert.equal(validateAll(draft(c, { kind: 'saved', amountText: '500' }), c)?.step, 'goal')
    assert.deepEqual([into.amount, into.category, into.merchant, into.description, into.goalId], [-50_000, 'savings', 'Holiday fund', 'Put money in', 'g_holiday'])
    const out = valid(buildTransaction(draft(c, { kind: 'saved', amountText: '500', goalId: 'g_holiday', direction: 'away' }), c))
    assert.equal(out.amount, 50_000)
    const paid = valid(buildTransaction(draft(c, { kind: 'debt', amountText: '1000', goalId: 'g_car' }), c))
    assert.deepEqual([paid.amount, paid.category, paid.description], [-100_000, 'debt', 'Paid some off'])
    const borrowed = valid(buildTransaction(draft(c, { kind: 'debt', amountText: '1000', goalId: 'g_car', direction: 'away' }), c))
    assert.deepEqual([borrowed.amount, borrowed.description], [100_000, 'Borrowed more'])
    assert.equal(buildTransaction(draft(c, { kind: 'debt', amountText: '1000', goalId: 'g_holiday' }), c), null)
  })

  it('sends a transaction the schema would reject back to the step that made it', () => {
    const t = buildTransaction(draft(c, { amountText: '5', merchant: 'x'.repeat(90), pickedCategory: 'other' }), c)
    assert.ok(t)
    assert.equal(invalidStepOf(t), 'where')
    assert.equal(invalidStepOf({ ...t, merchant: 'ok', description: 'n'.repeat(121) }), 'details')
    assert.equal(invalidStepOf({ ...t, merchant: 'ok' }), null)
  })
})

describe('summarize', () => {
  const base = { id: 'man_1', date: TODAY, description: '', accountId: 'acc_cheque' }
  it('words the toast for every kind', () => {
    assert.equal(plain(summarize({ ...base, merchant: 'Checkers', category: 'groceries', amount: -25_000 })), 'Added R 250,00 at Checkers to Groceries')
    assert.equal(plain(summarize({ ...base, merchant: 'Salary', category: 'income', amount: 25_000 })), 'Added R 250,00 from Salary')
    assert.equal(plain(summarize({ ...base, merchant: 'Holiday', category: 'savings', amount: -25_000 })), 'R 250,00 into Holiday')
    assert.equal(plain(summarize({ ...base, merchant: 'Holiday', category: 'savings', amount: 25_000 })), 'R 250,00 out of Holiday')
    assert.equal(plain(summarize({ ...base, merchant: 'Car', category: 'debt', amount: -25_000 })), 'R 250,00 paid off Car')
    assert.equal(plain(summarize({ ...base, merchant: 'Car', category: 'debt', amount: 25_000 })), 'R 250,00 more borrowed on Car')
  })
})

describe('reviewSummary', () => {
  const c = ctx({ savingsGoals: [holiday], debtGoals: [carLoan], customBudgets: [dateNights] })
  const read = (d: QuickAddDraft, at = c) => {
    const { headline, details } = reviewSummary(d, at)
    return [plain(headline.map((p) => p.text).join('')), plain(details.map((p) => p.text).join(' · '))]
  }
  const steps = (d: QuickAddDraft) => {
    const { headline, details } = reviewSummary(d, c)
    return Object.fromEntries([...headline, ...details].filter((p) => p.step).map((p) => [p.what, p.step]))
  }

  it('reads a spend back in a short headline and a row of details, each opening its step', () => {
    const d = draft(c, { amountText: '250', merchant: 'Woolworths', pickedCategory: 'groceries', budgetId: 'b_dates' })
    assert.deepEqual(read(d), ['Spent R 250,00 at Woolworths', 'Groceries · Date nights budget · Everyday cheque ·· 2411 · Today'])
    assert.deepEqual(steps(d), { type: 'kind', amount: 'amount', where: 'where', category: 'category', budget: 'details', account: 'details', date: 'details' })
  })

  it('leaves the account out when there was no choice, and dates older entries', () => {
    const single = ctx({ payable: [cheque] })
    const d = draft(single, { amountText: '80', pickedCategory: 'transport', date: '2026-11-03' })
    const [headline, details] = read(d, single)
    assert.equal(headline, 'Spent R 80,00')
    assert.match(details ?? '', /^Transport · 0?3 Nov$/)
    assert.equal(reviewSummary({ ...d, date: '2026-11-19' }, single).details.at(-1)?.text, 'Yesterday')
  })

  it('reads money in, savings and debt', () => {
    assert.deepEqual(read(draft(c, { kind: 'received', amountText: '5000', merchant: 'Salary', incomeGoalId: 'g_holiday' })), [
      'Received R 5 000,00 from Salary',
      'Everyday cheque ·· 2411 · Towards Holiday fund · Today',
    ])
    const saved = draft(c, { kind: 'saved', amountText: '500', goalId: 'g_holiday' })
    assert.deepEqual(read(saved), ['Put R 500,00 into Holiday fund', 'Today'])
    assert.equal(steps(saved).goal, 'goal')
    assert.equal(read({ ...saved, direction: 'away' })[0], 'Took R 500,00 out of Holiday fund')
    const debt = draft(c, { kind: 'debt', amountText: '1000', goalId: 'g_car' })
    assert.equal(read(debt)[0], 'Paid R 1 000,00 off Car loan')
    assert.equal(read({ ...debt, direction: 'away' })[0], 'Borrowed R 1 000,00 more on Car loan')
  })
})

describe('answerTrail', () => {
  const c = ctx({ merchantIndex: [woolworths] })
  it('lists the answers before the current step, ORORA’s own included', () => {
    const d = draft(c, { amountText: '250', merchant: 'Woolworths food' })
    assert.deepEqual(answerTrail(d, c, 'kind'), [])
    assert.deepEqual(answerTrail(d, c, 'amount'), ['Spent'])
    assert.deepEqual(answerTrail(d, c, 'where').map(plain), ['Spent', 'R 250,00'])
    assert.deepEqual(answerTrail(d, c, 'details').map(plain), ['Spent', 'R 250,00', 'Woolworths food', 'Groceries'])
    assert.deepEqual(answerTrail(d, c, 'review'), [])
  })
})

describe('effectsOf', () => {
  const d = buildDashboard({
    period: 'this-month',
    asOf: TODAY,
    historyFrom: '2025-01-01',
    transactions: [
      { id: 'shop', date: '2026-11-03', merchant: 'Checkers', description: '', category: 'groceries', amount: -45_000, accountId: 'acc_cheque' },
    ],
    budgets: [{ id: 'b_groceries', name: '', category: 'groceries', limit: 50_000, period: { kind: 'monthly' } }],
    goals: [holiday],
    overrides: {},
    accounts: [],
  })
  const c = flowContext(d, '2025-01-01', TODAY)

  it('shows a spend taking a budget over', () => {
    const t = buildTransaction(draft(c, { amountText: '100', merchant: 'Checkers' }), c)
    assert.ok(t)
    const [effect] = effectsOf(t, d)
    assert.equal(effect?.label, 'Groceries budget')
    assert.equal(effect?.tone, 'bad')
    assert.equal(plain(effect?.to), 'R 50 over')
  })

  it('shows money moving into a savings goal', () => {
    const t = buildTransaction(draft(c, { kind: 'saved', amountText: '1000', goalId: 'g_holiday' }), c)
    assert.ok(t)
    const [effect] = effectsOf(t, d)
    assert.equal(effect?.label, 'Holiday fund')
    assert.equal(effect?.tone, 'good')
    assert.equal(plain(effect?.to), 'R 1 000 saved')
  })
})

describe('counting a transaction that’s already here', () => {
  const laptop: Goal = { id: 'g_laptop', name: 'New laptop', kind: 'save', target: 3_000_000, startAmount: 0, createdAt: '2026-10-01' }
  const d = buildDashboard({
    period: 'this-month',
    asOf: TODAY,
    historyFrom: '2025-01-01',
    transactions: [
      { id: 'tx_transfer', date: '2026-11-01', merchant: 'Transfer to savings', description: '', category: 'other', amount: -100_000, accountId: 'acc_cheque' },
      { id: 'tx_shop', date: '2026-11-18', merchant: 'Checkers', description: '', category: 'groceries', amount: -45_000, accountId: 'acc_cheque' },
      { id: 'tx_taken', date: '2026-11-10', merchant: 'Savings pocket', description: '', category: 'other', amount: -20_000, accountId: 'acc_cheque' },
    ],
    budgets: [{ id: 'b_other', name: '', category: 'other', limit: 500_000, period: { kind: 'monthly' } }],
    goals: [laptop, holiday, carLoan],
    overrides: {},
    accounts: [cheque, card],
    goalLinks: { tx_taken: 'g_holiday' },
  })
  const c = flowContext(d, '2025-01-01', TODAY)
  const preset = { kind: 'saved' as const, goalId: 'g_laptop', direction: 'toward' as const }
  const start = initialDraft(preset, c)

  it('asks whether it’s already here, right after the goal, before any amount', () => {
    assert.equal(startStep(preset, start, c), 'link')
    assert.deepEqual(pathFor(start, c, preset), ['kind', 'link', 'amount', 'review'])
    assert.deepEqual(pathFor(draft(c, { kind: 'debt' }), c), ['kind', 'goal', 'link', 'amount', 'review'])
    assert.equal(stepAfter('goal', pathFor(draft(c, { kind: 'debt' }), c), 'debt'), 'link')
    // Taking money out or borrowing is always an amount.
    assert.deepEqual(pathFor({ ...start, direction: 'away' }, c, preset), ['kind', 'amount', 'review'])
    assert.deepEqual(pathFor(draft(c, { kind: 'saved', direction: 'away' }), c), ['kind', 'goal', 'amount', 'review'])
    // Nothing here to pick from: straight to the amount.
    const empty = { ...c, transactions: [] }
    assert.deepEqual(pathFor(initialDraft(preset, empty), empty, preset), ['kind', 'amount', 'review'])
  })

  it('needs an answer: a transaction, or “it’s not there”', () => {
    assert.match(validateStep('link', start, c).link ?? '', /Pick it/)
    assert.deepEqual(validateStep('link', { ...start, linkAnswered: true }, c), {})
    assert.deepEqual(validateStep('link', { ...start, linkId: 'tx_transfer', linkAnswered: true }, c), {})
    assert.match(validateStep('link', { ...start, linkId: 'tx_taken', linkAnswered: true }, c).link ?? '', /^Counts towards Holiday fund\./)
    assert.match(validateStep('link', { ...start, linkId: 'tx_gone', linkAnswered: true }, c).link ?? '', /isn’t here any more/)
  })

  it('goes from a picked transaction straight to the review, with no amount of its own', () => {
    const picked = { ...start, linkId: 'tx_transfer', linkAnswered: true }
    assert.deepEqual(pathFor(picked, c, preset), ['kind', 'link', 'review'])
    assert.equal(validateAll(picked, c), null)
    assert.equal(buildTransaction(picked, c), null)
    assert.equal(isDirty(picked), true)
    const summary = reviewSummary(picked, c)
    assert.equal(plain(summary.headline.map((p) => p.text).join('')), 'Count Transfer to savings towards New laptop')
    // Only the choices made here are answers; the amount and day come with the transaction.
    assert.deepEqual(
      summary.details.map((p) => [plain(p.text), p.step ?? null]),
      [
        ['R 1 000,00', null],
        ['1 Nov', null],
      ],
    )
    assert.deepEqual(
      [...summary.headline, ...summary.details].filter((p) => p.step).map((p) => [p.what, p.step]),
      [
        ['transaction', 'link'],
        ['goal', 'goal'],
      ],
    )
    const link = buildLink(picked, c)
    assert.ok(link)
    const { effects, spending } = linkEffects(link, d)
    assert.deepEqual(effects.map((e) => [e.label, plain(e.from), plain(e.to)]), [['New laptop', 'R 0 saved', 'R 1 000 saved']])
    assert.equal(spending, 'It stops counting as other spending.')
  })

  it('walks the amount path after “it’s not there”', () => {
    const notThere = { ...start, linkAnswered: true }
    assert.deepEqual(pathFor(notThere, c, preset), ['kind', 'link', 'amount', 'review'])
    assert.equal(validateAll(notThere, c)?.step, 'amount')
    assert.ok(buildTransaction({ ...notThere, amountText: '250' }, c))
    assert.deepEqual(answerTrail({ ...notThere, amountText: '250' }, c, 'amount'), ['Saved', 'New laptop'])
  })
})
