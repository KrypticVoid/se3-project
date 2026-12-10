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
import { QUICK_ADD_KINDS } from './quick-add-kinds'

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

function makeContext(extra: Partial<FlowContext> = {}): FlowContext {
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

function makeDraft(context: FlowContext, extra: Partial<QuickAddDraft> = {}): QuickAddDraft {
  return { ...initialDraft({}, context), ...extra }
}

describe('QUICK_ADD_KINDS', () => {
  it('lists every kind once, in the order offered', () => {
    assert.deepEqual(
      QUICK_ADD_KINDS.map((kind) => kind.id),
      ['spent', 'received', 'saved', 'debt'],
    )
  })
})

describe('accounts', () => {
  it('prefers a payable cheque account and never a statement one', () => {
    assert.equal(defaultAccountId([card, cheque]), 'acc_cheque')
    assert.equal(defaultAccountId([card]), 'acc_card')
    assert.equal(defaultAccountId([]), MANUAL_ACCOUNT_ID)
    const context = flowContext({ accounts: [statement, card], goals: [], budgets: { rows: [] } as never, merchantIndex: [] }, undefined, TODAY)
    assert.deepEqual(
      context.payable.map((item) => item.id),
      ['acc_card'],
    )
    assert.equal(defaultAccountId(context.payable), 'acc_card')
  })

  it('falls back to the default when the chosen account is gone', () => {
    const context = makeContext()
    assert.equal(withValidAccount(makeDraft(context, { accountId: 'acc_stmt' }), context).accountId, 'acc_cheque')
    assert.equal(withValidAccount(makeDraft(context, { accountId: 'acc_card' }), context).accountId, 'acc_card')
  })
})

describe('initialDraft and startStep', () => {
  it('opens on the kind question unless an entry point chose one', () => {
    const context = makeContext({ savingsGoals: [holiday], debtGoals: [carLoan] })
    const open = (preset: Parameters<typeof initialDraft>[0]) => startStep(preset, initialDraft(preset, context), context)
    assert.equal(open({}), 'kind')
    assert.equal(open({ kind: 'spent' }), 'amount')
    // Saved and debt ask which goal before the amount.
    assert.equal(open({ kind: 'debt' }), 'goal')
    assert.equal(open({ goalId: 'g_holiday' }), 'goal')
    assert.equal(open({ kind: 'saved', goalId: 'g_holiday', direction: 'toward' }), 'amount')
  })

  it('takes the kind from a preset goal and dates it today', () => {
    const context = makeContext({ savingsGoals: [holiday], debtGoals: [carLoan] })
    const draft = initialDraft({ goalId: 'g_car' }, context)
    assert.equal(draft.kind, 'debt')
    assert.equal(draft.goalId, 'g_car')
    assert.equal(draft.direction, 'toward')
    assert.equal(draft.date, TODAY)
    assert.equal(draft.accountId, 'acc_cheque')
    assert.equal(initialDraft({}, context).kind, 'spent')
    assert.equal(isDirty(draft), false)
    assert.equal(isDirty({ ...draft, amountText: '5' }), true)
  })
})

describe('pathFor', () => {
  it('asks everything for a spend with no hint', () => {
    const context = makeContext()
    assert.deepEqual(pathFor(makeDraft(context), context), ['kind', 'amount', 'where', 'category', 'details', 'review'])
  })

  it('skips the category when one keyword or the customer’s history is sure', () => {
    const context = makeContext({ merchantIndex: [woolworths] })
    assert.equal(categoryFor(makeDraft(context, { merchant: 'woolworths food' }), makeContext()).confident, true)
    assert.deepEqual(pathFor(makeDraft(context, { merchant: 'woolworths food' }), makeContext()), ['kind', 'amount', 'where', 'details', 'review'])
    const picked = makeDraft(context, pickFromHistory(woolworths, { amountText: '' }))
    assert.equal(picked.pickedCategory, 'groceries')
    assert.equal(picked.amountText, '450,50')
    assert.ok(!pathFor(picked, context).includes('category'))
    // A typed amount isn't replaced by the last one.
    assert.equal(pickFromHistory(woolworths, { amountText: '99' }).amountText, undefined)
  })

  it('asks the category when the customer tapped it, and again after they edit a history pick', () => {
    const context = makeContext({ merchantIndex: [woolworths] })
    const tapped = makeDraft(context, { merchant: 'xyz', pickedCategory: 'other' })
    assert.ok(pathFor(tapped, context).includes('category'))
    const picked = makeDraft(context, pickFromHistory(woolworths, { amountText: '1' }))
    const edited = { ...picked, ...typeMerchant('Corner shop', picked) }
    assert.equal(edited.pickedCategory, null)
    assert.ok(pathFor(edited, context).includes('category'))
  })

  it('skips the details with one payable account and nothing to assign; statement accounts never count', () => {
    const context = flowContext(
      { accounts: [cheque, statement], goals: [], budgets: { rows: [] } as never, merchantIndex: [] },
      undefined,
      TODAY,
    )
    assert.deepEqual(pathFor(makeDraft(context), context), ['kind', 'amount', 'where', 'category', 'review'])
    assert.deepEqual(pathFor(makeDraft(context, { kind: 'received' }), context), ['kind', 'amount', 'where', 'review'])
    // A custom budget to assign brings the details back for a spend.
    const withBudget = { ...context, customBudgets: [dateNights] }
    assert.ok(pathFor(makeDraft(withBudget), withBudget).includes('details'))
  })

  it('asks a single-account customer the details of money in when a savings goal could take it', () => {
    const context = makeContext({ payable: [cheque], savingsGoals: [holiday] })
    assert.deepEqual(pathFor(makeDraft(context, { kind: 'received' }), context), ['kind', 'amount', 'where', 'details', 'review'])
  })

  it('asks saved and debt which goal first, unless the entry point brought one', () => {
    const context = makeContext({ savingsGoals: [holiday], debtGoals: [carLoan] })
    assert.deepEqual(pathFor(makeDraft(context, { kind: 'saved' }), context), ['kind', 'goal', 'amount', 'review'])
    const preset = { kind: 'saved' as const, goalId: 'g_holiday', direction: 'toward' as const }
    assert.deepEqual(pathFor(initialDraft(preset, context), context, preset), ['kind', 'amount', 'review'])
    // Switching kind away from the preset goal brings the question back.
    assert.deepEqual(pathFor({ ...initialDraft(preset, context), kind: 'debt' }, context, preset), ['kind', 'goal', 'amount', 'review'])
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
  const context = makeContext()

  it('checks the amount', () => {
    assert.ok(validateStep('amount', makeDraft(context, { amountText: '' }), context).amount)
    assert.ok(validateStep('amount', makeDraft(context, { amountText: '0' }), context).amount)
    assert.deepEqual(validateStep('amount', makeDraft(context, { amountText: '99,95' }), context), {})
    // Thousands marks are read as such (lib/money parseMoneyInput), so this is R 1 234,56.
    assert.deepEqual(validateStep('amount', makeDraft(context, { amountText: '1,234.56' }), context), {})
    assert.match(validateStep('amount', makeDraft(context, { amountText: '100000001' }), context).amount ?? '', /more than one transaction/)
  })

  it('keeps the merchant to what the schema stores', () => {
    assert.ok(validateStep('where', makeDraft(context, { merchant: 'x'.repeat(81) }), context).merchant)
    assert.deepEqual(validateStep('where', makeDraft(context, { merchant: 'x'.repeat(80) }), context), {})
  })

  it('needs a category for a spend and a goal for saved or debt', () => {
    assert.equal(validateStep('category', makeDraft(context, { merchant: '' }), context).category, 'Pick a category')
    assert.deepEqual(validateStep('category', makeDraft(context, { merchant: 'Checkers' }), context), {})
    assert.equal(validateStep('goal', makeDraft(context, { kind: 'saved' }), context).goal, 'Choose a goal first')
  })

  it('checks the date against today and the history on this device, and the account', () => {
    assert.match(validateStep('details', makeDraft(context, { date: '2026-11-21' }), context).date ?? '', /future/)
    assert.match(validateStep('details', makeDraft(context, { date: '2025-10-31' }), context).date ?? '', /from 0?1 Nov 2025 on/)
    assert.deepEqual(validateStep('details', makeDraft(context, { date: '2025-11-01' }), context), {})
    assert.ok(validateStep('details', makeDraft(context, { date: '' }), context).date)
    assert.ok(validateStep('details', makeDraft(context, { accountId: 'acc_stmt' }), context).account)
    assert.ok(validateStep('details', makeDraft(context, { accountId: MANUAL_ACCOUNT_ID }), context).account)
    const cash = makeContext({ payable: [] })
    assert.deepEqual(validateStep('details', makeDraft(cash), cash), {})
    assert.ok(validateStep('details', makeDraft(context, { note: 'n'.repeat(121) }), context).note)
  })

  it('finds the first step with a problem across the whole kind', () => {
    assert.equal(validateAll(makeDraft(context), context)?.step, 'amount')
    assert.equal(validateAll(makeDraft(context, { amountText: '50' }), context)?.step, 'category')
    assert.equal(validateAll(makeDraft(context, { amountText: '50', merchant: 'Checkers', date: '2030-01-01' }), context)?.step, 'details')
    assert.equal(validateAll(makeDraft(context, { amountText: '50', merchant: 'Checkers' }), context), null)
    assert.equal(validateAll(makeDraft(context, { kind: 'received', amountText: '50' }), context), null)
  })
})

describe('buildTransaction', () => {
  const context = makeContext({ savingsGoals: [holiday], debtGoals: [carLoan], customBudgets: [dateNights] })
  const valid = (transaction: ReturnType<typeof buildTransaction>) => {
    assert.ok(transaction)
    assert.ok(transactionSchema.safeParse({ ...transaction, id: 'man_1' }).success)
    return transaction
  }

  it('makes a spend negative, named after its category when no merchant is given', () => {
    const transaction = valid(buildTransaction(makeDraft(context, { amountText: '250', pickedCategory: 'dining' }), context))
    assert.equal(transaction.amount, -25_000)
    assert.equal(transaction.merchant, 'Eating out')
    assert.equal(transaction.category, 'dining')
    assert.equal(transaction.description, '')
    assert.equal(transaction.accountId, 'acc_cheque')
    assert.equal(transaction.source, 'manual')
    assert.equal('budgetId' in transaction, false)
    const assigned = valid(buildTransaction(makeDraft(context, { amountText: '250', merchant: ' Nando’s ', pickedCategory: 'dining', budgetId: 'b_dates', note: ' Anniversary ' }), context))
    assert.equal(assigned.budgetId, 'b_dates')
    assert.equal(assigned.merchant, 'Nando’s')
    assert.equal(assigned.description, 'Anniversary')
    assert.equal(buildTransaction(makeDraft(context, { amountText: '250' }), context), null)
  })

  it('makes money in positive income, towards a goal when chosen', () => {
    const transaction = valid(buildTransaction(makeDraft(context, { kind: 'received', amountText: '1000' }), context))
    assert.deepEqual([transaction.amount, transaction.category, transaction.merchant, transaction.description, 'goalId' in transaction], [100_000, 'income', 'Money in', '', false])
    const toward = valid(buildTransaction(makeDraft(context, { kind: 'received', amountText: '1000', merchant: 'Salary', incomeGoalId: 'g_holiday' }), context))
    assert.equal(toward.goalId, 'g_holiday')
    assert.equal(toward.description, 'Towards Holiday fund')
    assert.equal(plain(summarize(toward, 'Holiday fund')), 'Added R 1 000,00 from Salary, towards Holiday fund')
    const noted = valid(buildTransaction(makeDraft(context, { kind: 'received', amountText: '1000', incomeGoalId: 'g_holiday', note: 'Bonus' }), context))
    assert.equal(noted.description, 'Bonus')
    assert.equal(noted.goalId, 'g_holiday')
  })

  it('moves savings and debt goals in both directions', () => {
    const into = valid(buildTransaction(makeDraft(context, { kind: 'saved', amountText: '500', goalId: 'g_holiday' }), context))
    assert.equal(validateAll(makeDraft(context, { kind: 'saved', amountText: '500' }), context)?.step, 'goal')
    assert.deepEqual([into.amount, into.category, into.merchant, into.description, into.goalId], [-50_000, 'savings', 'Holiday fund', 'Put money in', 'g_holiday'])
    const out = valid(buildTransaction(makeDraft(context, { kind: 'saved', amountText: '500', goalId: 'g_holiday', direction: 'away' }), context))
    assert.equal(out.amount, 50_000)
    const paid = valid(buildTransaction(makeDraft(context, { kind: 'debt', amountText: '1000', goalId: 'g_car' }), context))
    assert.deepEqual([paid.amount, paid.category, paid.description], [-100_000, 'debt', 'Paid some off'])
    const borrowed = valid(buildTransaction(makeDraft(context, { kind: 'debt', amountText: '1000', goalId: 'g_car', direction: 'away' }), context))
    assert.deepEqual([borrowed.amount, borrowed.description], [100_000, 'Borrowed more'])
    assert.equal(buildTransaction(makeDraft(context, { kind: 'debt', amountText: '1000', goalId: 'g_holiday' }), context), null)
  })

  it('sends a transaction the schema would reject back to the step that made it', () => {
    const transaction = buildTransaction(makeDraft(context, { amountText: '5', merchant: 'x'.repeat(90), pickedCategory: 'other' }), context)
    assert.ok(transaction)
    assert.equal(invalidStepOf(transaction), 'where')
    assert.equal(invalidStepOf({ ...transaction, merchant: 'ok', description: 'n'.repeat(121) }), 'details')
    assert.equal(invalidStepOf({ ...transaction, merchant: 'ok' }), null)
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
  const context = makeContext({ savingsGoals: [holiday], debtGoals: [carLoan], customBudgets: [dateNights] })
  const read = (draft: QuickAddDraft, at = context) => {
    const { headline, details } = reviewSummary(draft, at)
    return [plain(headline.map((part) => part.text).join('')), plain(details.map((part) => part.text).join(' · '))]
  }
  const steps = (draft: QuickAddDraft) => {
    const { headline, details } = reviewSummary(draft, context)
    return Object.fromEntries([...headline, ...details].filter((part) => part.step).map((part) => [part.what, part.step]))
  }

  it('reads a spend back in a short headline and a row of details, each opening its step', () => {
    const draft = makeDraft(context, { amountText: '250', merchant: 'Woolworths', pickedCategory: 'groceries', budgetId: 'b_dates' })
    assert.deepEqual(read(draft), ['Spent R 250,00 at Woolworths', 'Groceries · Date nights budget · Everyday cheque ·· 2411 · Today'])
    assert.deepEqual(steps(draft), { type: 'kind', amount: 'amount', where: 'where', category: 'category', budget: 'details', account: 'details', date: 'details' })
  })

  it('leaves the account out when there was no choice, and dates older entries', () => {
    const single = makeContext({ payable: [cheque] })
    const draft = makeDraft(single, { amountText: '80', pickedCategory: 'transport', date: '2026-11-03' })
    const [headline, details] = read(draft, single)
    assert.equal(headline, 'Spent R 80,00')
    assert.match(details ?? '', /^Transport · 0?3 Nov$/)
    assert.equal(reviewSummary({ ...draft, date: '2026-11-19' }, single).details.at(-1)?.text, 'Yesterday')
  })

  it('reads money in, savings and debt', () => {
    assert.deepEqual(read(makeDraft(context, { kind: 'received', amountText: '5000', merchant: 'Salary', incomeGoalId: 'g_holiday' })), [
      'Received R 5 000,00 from Salary',
      'Everyday cheque ·· 2411 · Towards Holiday fund · Today',
    ])
    const saved = makeDraft(context, { kind: 'saved', amountText: '500', goalId: 'g_holiday' })
    assert.deepEqual(read(saved), ['Put R 500,00 into Holiday fund', 'Today'])
    assert.equal(steps(saved).goal, 'goal')
    assert.equal(read({ ...saved, direction: 'away' })[0], 'Took R 500,00 out of Holiday fund')
    const debt = makeDraft(context, { kind: 'debt', amountText: '1000', goalId: 'g_car' })
    assert.equal(read(debt)[0], 'Paid R 1 000,00 off Car loan')
    assert.equal(read({ ...debt, direction: 'away' })[0], 'Borrowed R 1 000,00 more on Car loan')
  })
})

describe('answerTrail', () => {
  const context = makeContext({ merchantIndex: [woolworths] })
  it('lists the answers before the current step, ORORA’s own included', () => {
    const draft = makeDraft(context, { amountText: '250', merchant: 'Woolworths food' })
    assert.deepEqual(answerTrail(draft, context, 'kind'), [])
    assert.deepEqual(answerTrail(draft, context, 'amount'), ['Spent'])
    assert.deepEqual(answerTrail(draft, context, 'where').map(plain), ['Spent', 'R 250,00'])
    assert.deepEqual(answerTrail(draft, context, 'details').map(plain), ['Spent', 'R 250,00', 'Woolworths food', 'Groceries'])
    assert.deepEqual(answerTrail(draft, context, 'review'), [])
  })
})

describe('effectsOf', () => {
  const dashboard = buildDashboard({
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
  const context = flowContext(dashboard, '2025-01-01', TODAY)

  it('shows a spend taking a budget over', () => {
    const transaction = buildTransaction(makeDraft(context, { amountText: '100', merchant: 'Checkers' }), context)
    assert.ok(transaction)
    const [effect] = effectsOf(transaction, dashboard)
    assert.equal(effect?.label, 'Groceries budget')
    assert.equal(effect?.tone, 'bad')
    assert.equal(plain(effect?.to), 'R 50 over')
  })

  it('shows money moving into a savings goal', () => {
    const transaction = buildTransaction(makeDraft(context, { kind: 'saved', amountText: '1000', goalId: 'g_holiday' }), context)
    assert.ok(transaction)
    const [effect] = effectsOf(transaction, dashboard)
    assert.equal(effect?.label, 'Holiday fund')
    assert.equal(effect?.tone, 'good')
    assert.equal(plain(effect?.to), 'R 1 000 saved')
  })
})

describe('counting a transaction that’s already here', () => {
  const laptop: Goal = { id: 'g_laptop', name: 'New laptop', kind: 'save', target: 3_000_000, startAmount: 0, createdAt: '2026-10-01' }
  const dashboard = buildDashboard({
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
  const context = flowContext(dashboard, '2025-01-01', TODAY)
  const preset = { kind: 'saved' as const, goalId: 'g_laptop', direction: 'toward' as const }
  const start = initialDraft(preset, context)

  it('asks whether it’s already here, right after the goal, before any amount', () => {
    assert.equal(startStep(preset, start, context), 'link')
    assert.deepEqual(pathFor(start, context, preset), ['kind', 'link', 'amount', 'review'])
    assert.deepEqual(pathFor(makeDraft(context, { kind: 'debt' }), context), ['kind', 'goal', 'link', 'amount', 'review'])
    assert.equal(stepAfter('goal', pathFor(makeDraft(context, { kind: 'debt' }), context), 'debt'), 'link')
    // Taking money out or borrowing is always an amount.
    assert.deepEqual(pathFor({ ...start, direction: 'away' }, context, preset), ['kind', 'amount', 'review'])
    assert.deepEqual(pathFor(makeDraft(context, { kind: 'saved', direction: 'away' }), context), ['kind', 'goal', 'amount', 'review'])
    // Nothing here to pick from: straight to the amount.
    const empty = { ...context, transactions: [] }
    assert.deepEqual(pathFor(initialDraft(preset, empty), empty, preset), ['kind', 'amount', 'review'])
  })

  it('needs an answer: a transaction, or “it’s not there”', () => {
    assert.match(validateStep('link', start, context).link ?? '', /Pick it/)
    assert.deepEqual(validateStep('link', { ...start, linkAnswered: true }, context), {})
    assert.deepEqual(validateStep('link', { ...start, linkId: 'tx_transfer', linkAnswered: true }, context), {})
    assert.match(validateStep('link', { ...start, linkId: 'tx_taken', linkAnswered: true }, context).link ?? '', /^Counts towards Holiday fund\./)
    assert.match(validateStep('link', { ...start, linkId: 'tx_gone', linkAnswered: true }, context).link ?? '', /isn’t here any more/)
  })

  it('goes from a picked transaction straight to the review, with no amount of its own', () => {
    const picked = { ...start, linkId: 'tx_transfer', linkAnswered: true }
    assert.deepEqual(pathFor(picked, context, preset), ['kind', 'link', 'review'])
    assert.equal(validateAll(picked, context), null)
    assert.equal(buildTransaction(picked, context), null)
    assert.equal(isDirty(picked), true)
    const summary = reviewSummary(picked, context)
    assert.equal(plain(summary.headline.map((part) => part.text).join('')), 'Count Transfer to savings towards New laptop')
    // Only the choices made here are answers; the amount and day come with the transaction.
    assert.deepEqual(
      summary.details.map((part) => [plain(part.text), part.step ?? null]),
      [
        ['R 1 000,00', null],
        ['1 Nov', null],
      ],
    )
    assert.deepEqual(
      [...summary.headline, ...summary.details].filter((part) => part.step).map((part) => [part.what, part.step]),
      [
        ['transaction', 'link'],
        ['goal', 'goal'],
      ],
    )
    const link = buildLink(picked, context)
    assert.ok(link)
    const { effects, spending } = linkEffects(link, dashboard)
    assert.deepEqual(effects.map((effect) => [effect.label, plain(effect.from), plain(effect.to)]), [['New laptop', 'R 0 saved', 'R 1 000 saved']])
    assert.equal(spending, 'It stops counting as other spending.')
  })

  it('walks the amount path after “it’s not there”', () => {
    const notThere = { ...start, linkAnswered: true }
    assert.deepEqual(pathFor(notThere, context, preset), ['kind', 'link', 'amount', 'review'])
    assert.equal(validateAll(notThere, context)?.step, 'amount')
    assert.ok(buildTransaction({ ...notThere, amountText: '250' }, context))
    assert.deepEqual(answerTrail({ ...notThere, amountText: '250' }, context, 'amount'), ['Saved', 'New laptop'])
  })
})
