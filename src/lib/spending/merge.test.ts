import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AI_DEFAULTS } from '~/lib/ai/mode'
import { mergeSetting } from './merge'
import type { Budget, Goal } from './schema'

const budget = (id: string, limit: number): Budget => ({ id, name: '', category: 'dining', limit, period: { kind: 'monthly' } })
const goal = (id: string): Goal => ({ id, name: id, kind: 'save', target: 100_000, startAmount: 0, createdAt: '2026-11-01' })

describe('joining a device copy with the backup', () => {
  it('keeps everything in either, and the backup’s version of anything in both', () => {
    const merged = mergeSetting('budgets', [budget('a', 100), budget('b', 200)], [budget('b', 999), budget('c', 300)])
    assert.deepEqual(
      merged.map((item) => [item.id, item.limit]),
      [
        ['a', 100],
        ['b', 200],
        ['c', 300],
      ],
    )
  })

  it('joins category changes the same way', () => {
    assert.deepEqual(mergeSetting('overrides', { t1: 'dining', t2: 'groceries' }, { t2: 'transport', t3: 'shopping' }), {
      t1: 'dining',
      t2: 'groceries',
      t3: 'shopping',
    })
  })

  it('never makes a list longer than it may be', () => {
    const backup = Array.from({ length: 25 }, (_, i) => goal(`b${i}`))
    const mine = Array.from({ length: 10 }, (_, i) => goal(`m${i}`))
    assert.equal(mergeSetting('goals', backup, mine).length, 30)
  })

  it('takes the AI choice made last, from either side', () => {
    const backup = { ai: { on: true, read: true, sort: false, changedAt: 100 } }
    const mine = { ai: { on: false, read: true, sort: false, changedAt: 200 } }
    assert.deepEqual(mergeSetting('preferences', backup, mine), mine)
    assert.deepEqual(mergeSetting('preferences', mine, backup), mine)
  })

  it('lets AI off win when both were changed at the same moment', () => {
    const on = { ai: { on: true, read: null, sort: true, changedAt: 100 } }
    const off = { ai: { on: false, read: null, sort: true, changedAt: 100 } }
    assert.equal(mergeSetting('preferences', on, off).ai.on, false)
    assert.equal(mergeSetting('preferences', off, on).ai.on, false)
  })

  it('joins removed bank transactions by id, within the list’s limit', () => {
    const hidden = (id: string) => ({ id, accountId: 'acc_cheque', date: '2026-11-10', hiddenAt: '2026-11-20T10:00:00.000Z' })
    assert.deepEqual(
      mergeSetting('hidden', [hidden('a'), hidden('b')], [hidden('b'), hidden('c')]).map((item) => item.id),
      ['a', 'b', 'c'],
    )
    const many = Array.from({ length: 5001 }, (_, i) => hidden(`h${i}`))
    assert.equal(mergeSetting('hidden', many, [hidden('extra')]).length, 5000)
  })

  it('joins two untouched copies without trouble', () => {
    assert.deepEqual(mergeSetting('preferences', { ai: AI_DEFAULTS }, { ai: AI_DEFAULTS }), { ai: AI_DEFAULTS })
  })
})
