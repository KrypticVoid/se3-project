import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { monthsNeeded, periodWindow } from './periods'

describe('periodWindow', () => {
  it('compares month-to-date with the same days last month', () => {
    const period = periodWindow('this-month', '2026-03-31')
    assert.deepEqual(period.range, { from: '2026-03-01', to: '2026-03-31' })
    // 31 March − 1 month clamps to 28 February.
    assert.deepEqual(period.previous, { from: '2026-02-01', to: '2026-02-28' })
    assert.equal(period.chart.to, '2026-03-31')
    assert.equal(period.granularity, 'day')
  })
  it('counts this month in multi-month periods, compared with the same days before', () => {
    const period = periodWindow('3m', '2026-11-26')
    assert.deepEqual(period.range, { from: '2026-09-01', to: '2026-11-26' })
    assert.deepEqual(period.previous, { from: '2026-06-01', to: '2026-08-26' })
    assert.deepEqual(period.chart, { from: '2026-09-01', to: '2026-11-30' })
    assert.equal(period.granularity, 'week')
  })
  it('spans twelve months including this one', () => {
    const period = periodWindow('12m', '2026-12-03')
    assert.deepEqual(period.range, { from: '2026-01-01', to: '2026-12-03' })
    assert.deepEqual(period.previous, { from: '2025-01-01', to: '2025-12-03' })
    assert.equal(period.granularity, 'month')
  })
  it('crosses year boundaries', () => {
    const period = periodWindow('last-month', '2026-01-10')
    assert.deepEqual(period.range, { from: '2025-12-01', to: '2025-12-31' })
    assert.deepEqual(period.previous, { from: '2025-11-01', to: '2025-11-30' })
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
