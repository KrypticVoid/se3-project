import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkBudget, checkGoal, suggestionProblem, tidyRate, type BudgetDraft, type GoalDraft } from './plan-forms'

const today = '2026-11-30'
const plain = (text = '') => text.replace(/[  ]/g, ' ')

describe('checkBudget', () => {
  const draft = (patch: Partial<BudgetDraft> = {}): BudgetDraft => ({
    category: 'groceries',
    name: '',
    amount: '3 000,00',
    repeat: 'monthly',
    from: today,
    to: '2026-12-31',
    ...patch,
  })
  const ctx = { today, categoryTaken: false }

  it('takes a monthly category budget with a limit', () => {
    assert.deepEqual(checkBudget(draft(), ctx), { errors: {}, limit: 300_000 })
  })

  it('needs a name when there is no category, and keeps it short', () => {
    assert.match(checkBudget(draft({ category: '' }), ctx).errors.name ?? '', /Name it/)
    assert.deepEqual(checkBudget(draft({ category: '', name: 'Date nights' }), ctx).errors, {})
    assert.match(checkBudget(draft({ name: 'x'.repeat(41) }), ctx).errors.name ?? '', /40 characters/)
  })

  it('says when the category already has a monthly budget', () => {
    assert.equal(checkBudget(draft(), { ...ctx, categoryTaken: true }).errors.category, 'Groceries already has a monthly budget.')
    // Between dates, a second one for the category is fine (a trip, a one-off).
    assert.equal(checkBudget(draft({ repeat: 'dates' }), { ...ctx, categoryTaken: true }).errors.category, undefined)
  })

  it('needs a limit above R 0 that is a real amount', () => {
    assert.equal(checkBudget(draft({ amount: '' }), ctx).errors.amount, 'Enter a limit, like 3 000.')
    assert.match(plain(checkBudget(draft({ amount: '0' }), ctx).errors.amount), /above R 0/)
    assert.match(checkBudget(draft({ amount: '12.345' }), ctx).errors.amount ?? '', /two decimals/)
    assert.match(checkBudget(draft({ amount: 'abc' }), ctx).errors.amount ?? '', /numbers only/i)
    assert.match(plain(checkBudget(draft({ amount: '200000000' }), ctx).errors.amount), /R 100 000 000 or less/)
    assert.equal(checkBudget(draft({ amount: 'abc' }), ctx).limit, null)
  })

  it('checks dates between which a budget runs', () => {
    const dated = (from: string, to: string) => checkBudget(draft({ repeat: 'dates', from, to }), ctx).errors
    assert.deepEqual(dated('2026-12-01', '2026-12-31'), {})
    assert.deepEqual(dated('2026-12-01', '2026-12-01'), {}, 'a one-day budget is fine')
    assert.equal(dated('2026-12-10', '2026-12-01').to, 'The end date can’t be before the start date.')
    assert.match(dated('2026-01-01', '2027-06-01').to ?? '', /a year or less/)
    assert.match(dated('2025-01-01', '2025-02-01').from ?? '', /from 30 Nov 2025 on/)
    assert.match(dated('2027-01-01', '2029-01-01').to ?? '', /by 30 Nov 2028/)
    assert.equal(dated('', '2026-12-31').from, 'Pick a start date.')
    assert.equal(dated('2026-12-01', '2026-02-30').to, 'Pick an end date.')
  })

  it('lets an edited budget keep dates that are now out of range', () => {
    const kept = { ...ctx, initialDates: { from: '2025-06-01', to: '2025-06-30' } }
    assert.deepEqual(checkBudget(draft({ repeat: 'dates', from: '2025-06-01', to: '2025-06-30' }), kept).errors, {})
  })

  it('asks to finish a half-typed date', () => {
    const errors = checkBudget(draft({ repeat: 'dates', from: '' }), { ...ctx, unfinished: { from: true } }).errors
    assert.match(errors.from ?? '', /Finish the start date/)
  })
})

describe('checkGoal', () => {
  const draft = (patch: Partial<GoalDraft> = {}): GoalDraft => ({
    kind: 'save',
    name: 'Holiday fund',
    target: '20 000',
    start: '',
    dueDate: '',
    accountId: '',
    rate: '',
    repayment: '',
    ...patch,
  })
  const ctx = { today, otherNames: ['Emergency fund'], accountIds: ['card_1'] }
  const none = { rate: undefined, repayment: undefined }

  it('takes a savings goal with nothing saved yet', () => {
    assert.deepEqual(checkGoal(draft(), ctx), { errors: {}, target: 2_000_000, start: 0, ...none })
    assert.deepEqual(checkGoal(draft({ start: '2 500,50' }), ctx), { errors: {}, target: 2_000_000, start: 250_050, ...none })
  })

  it('needs a name that is new', () => {
    assert.match(checkGoal(draft({ name: '  ' }), ctx).errors.name ?? '', /Holiday fund/)
    assert.match(checkGoal(draft({ kind: 'debt', name: '' }), ctx).errors.name ?? '', /Credit card/)
    assert.equal(checkGoal(draft({ name: 'emergency FUND' }), ctx).errors.name, 'You already have a goal called “emergency FUND”.')
    assert.match(checkGoal(draft({ name: 'x'.repeat(41) }), ctx).errors.name ?? '', /40 characters/)
  })

  it('needs a target above R 0, and owed above R 0 for a debt', () => {
    assert.equal(checkGoal(draft({ target: '' }), ctx).errors.target, 'How much do you want to save?')
    assert.equal(checkGoal(draft({ kind: 'debt', target: '' }), ctx).errors.target, 'How much do you owe right now?')
    assert.match(plain(checkGoal(draft({ kind: 'debt', target: '0' }), ctx).errors.target), /above R 0/)
  })

  it('keeps what is already saved within the goal', () => {
    assert.match(plain(checkGoal(draft({ start: '25 000' }), ctx).errors.start), /more than the goal of R 20 000,00/)
    assert.deepEqual(checkGoal(draft({ start: '20 000' }), ctx).errors, {})
    assert.deepEqual(checkGoal(draft({ start: '0' }), ctx).errors, {})
    assert.match(checkGoal(draft({ start: '-5' }), ctx).errors.start ?? '', /minus/)
    // A debt has no starting amount to check.
    assert.deepEqual(checkGoal(draft({ kind: 'debt', start: 'junk' }), ctx).errors, {})
  })

  it('wants a date after today and within reach', () => {
    assert.match(checkGoal(draft({ dueDate: today }), ctx).errors.due ?? '', /from 1 Dec 2026 on/)
    assert.deepEqual(checkGoal(draft({ dueDate: '2027-06-30' }), ctx).errors, {})
    assert.match(checkGoal(draft({ dueDate: '2070-01-01' }), ctx).errors.due ?? '', /by 30 Nov 2066/)
    assert.match(checkGoal(draft(), { ...ctx, dueUnfinished: true }).errors.due ?? '', /Finish the date/)
    // An edit can keep a date that has since passed.
    assert.deepEqual(checkGoal(draft({ dueDate: '2026-10-31' }), { ...ctx, initialDueDate: '2026-10-31' }).errors, {})
  })

  it('only links a debt to a connected card', () => {
    assert.deepEqual(checkGoal(draft({ kind: 'debt', accountId: 'card_1' }), ctx).errors, {})
    assert.match(checkGoal(draft({ kind: 'debt', accountId: 'gone' }), ctx).errors.account ?? '', /isn’t connected/)
  })

  it('reads a debt’s interest rate and monthly repayment, both optional', () => {
    const debt = (patch: Partial<GoalDraft>) => checkGoal(draft({ kind: 'debt', ...patch }), ctx)
    assert.deepEqual(debt({}), { errors: {}, target: 2_000_000, start: 0, ...none })
    assert.equal(debt({ rate: '20,75' }).rate, 20.75)
    assert.equal(debt({ rate: '7%' }).rate, 7)
    assert.equal(debt({ repayment: '1 500' }).repayment, 150_000)
    assert.match(debt({ rate: '75' }).errors.rate ?? '', /up to 60%/)
    assert.match(debt({ rate: '1.2.3' }).errors.rate ?? '', /like 20.75/)
    assert.match(plain(debt({ repayment: '0' }).errors.repayment), /above R 0/)
    // Savings goals ignore both.
    assert.deepEqual(checkGoal(draft({ rate: 'junk', repayment: 'junk' }), ctx).errors, {})
  })

  it('keeps a typed rate to digits and one decimal mark', () => {
    assert.equal(tidyRate('20.75%'), '20.75')
    assert.equal(tidyRate('2a0,7,5'), '20,75')
  })
})

describe('suggestionProblem', () => {
  it('needs a limit above R 0 once a suggestion is ticked', () => {
    assert.equal(suggestionProblem('').error, 'Enter a limit, like 3 000.')
    assert.equal(suggestionProblem('1 200,00').cents, 120_000)
  })
})
