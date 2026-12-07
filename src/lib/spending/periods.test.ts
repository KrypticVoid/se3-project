import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { monthsNeeded, periodWindow } from './periods'

describe('periodWindow', () => {
  it('compares month-to-date with the same days last month', () => {
    const w = periodWindow('this-month', '2026-03-31')
    assert.deepEqual(w.range, { from: '2026-03-01', to: '2026-03-31' })
    // 31 March − 1 month clamps to 28 February.
    assert.deepEqual(w.previous, { from: '2026-02-01', to: '2026-02-28' })
    assert.equal(w.chart.to, '2026-03-31')
    assert.equal(w.granularity, 'day')
  })
  it('counts this month in multi-month periods, compared with the same days before', () => {
    const w = periodWindow('3m', '2026-11-26')
    assert.deepEqual(w.range, { from: '2026-09-01', to: '2026-11-26' })
    assert.deepEqual(w.previous, { from: '2026-06-01', to: '2026-08-26' })
    assert.deepEqual(w.chart, { from: '2026-09-01', to: '2026-11-30' })
    assert.equal(w.granularity, 'week')
  })
  it('spans twelve months including this one', () => {
    const w = periodWindow('12m', '2026-12-03')
    assert.deepEqual(w.range, { from: '2026-01-01', to: '2026-12-03' })
    assert.deepEqual(w.previous, { from: '2025-01-01', to: '2025-12-03' })
    assert.equal(w.granularity, 'month')
  })
  it('crosses year boundaries', () => {
    const w = periodWindow('last-month', '2026-01-10')
    assert.deepEqual(w.range, { from: '2025-12-01', to: '2025-12-31' })
    assert.deepEqual(w.previous, { from: '2025-11-01', to: '2025-11-30' })
  })
})

describe('monthsNeeded', () => {
  it('covers the comparison period and the 12-month trend', () => {
    const months = monthsNeeded('12m', '2026-11-26')
    assert.equal(months[0], '2024-12')
    assert.equal(months.at(-1), '2026-11')
    assert.equal(months.length, 24)
  })
})
