import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { goalHistory } from './dashboard/goals'
import { goalSeries } from './goal-series'
import type { GoalRow } from './insights'
import type { Goal } from './schema'

const asOf = '2026-11-27'

function row(overrides: Omit<Partial<GoalRow>, 'goal'> & { goal?: Partial<Goal> } = {}): GoalRow {
  const goal: Goal = { id: 'g1', name: 'Holiday fund', kind: 'save', target: 3_000_000, startAmount: 800_000, createdAt: '2026-08-01', ...overrides.goal }
  const { goal: _goal, ...rest } = overrides
  return {
    goal,
    current: 1_400_000,
    progress: 1_400_000 / 3_000_000,
    remaining: 1_600_000,
    thisMonth: 0,
    monthlyNeeded: null,
    status: 'open',
    lastActivity: '2026-11-03',
    since: goal.createdAt,
    pace: 200_000,
    // R 16 000 to go at R 2 000 a month: eight months.
    projectedDate: '2027-07-29',
    reachedOn: null,
    interest: null,
    history: [
      { date: '2026-09-03', level: 1_000_000, moves: 1 },
      { date: '2026-10-03', level: 1_200_000, moves: 1 },
      { date: '2026-11-03', level: 1_400_000, moves: 2 },
    ],
    ...rest,
  }
}

describe('goal history', () => {
  it('runs the level up day by day, with the starting savings in it', () => {
    const goal: Goal = { id: 'g1', name: 'Car', kind: 'save', target: 1_000_000, startAmount: 100_000, createdAt: '2026-08-01' }
    const moves = [
      { date: '2026-09-10', effect: 50_000 },
      { date: '2026-09-01', effect: 20_000 },
      { date: '2026-09-10', effect: 30_000 },
    ]
    assert.deepEqual(goalHistory(goal, moves), [
      { date: '2026-09-01', level: 120_000, moves: 1 },
      { date: '2026-09-10', level: 200_000, moves: 2 },
    ])
  })

  it('counts a debt as what’s paid off, never below nothing or past its total', () => {
    const debt: Goal = { id: 'g2', name: 'Card', kind: 'debt', target: 500_000, startAmount: 0, createdAt: '2026-08-01' }
    const moves = [
      { date: '2026-08-05', effect: -100_000 },
      { date: '2026-09-01', effect: 300_000 },
      { date: '2026-10-01', effect: 400_000 },
    ]
    assert.deepEqual(
      goalHistory(debt, moves).map((point) => point.level),
      [0, 200_000, 500_000],
    )
  })
})

describe('goal series', () => {
  it('goes month by month over a long course, naming the year once it crosses one', () => {
    const series = goalSeries(row(), asOf)
    assert.equal(series.granularity, 'month')
    assert.equal(series.steps[0]?.from, '2026-08-01')
    assert.equal(series.steps.at(-1)?.key, '2027-07')
    assert.deepEqual(
      series.steps.slice(0, 2).map((step) => step.label),
      ['Aug ’26', 'Sept ’26'],
    )
  })

  it('holds the level each step ended on, up to today', () => {
    const series = goalSeries(row(), asOf)
    assert.equal(series.start, 800_000)
    assert.deepEqual(series.values.slice(0, 5), [800_000, 1_000_000, 1_200_000, 1_400_000, null])
    assert.deepEqual(series.added.slice(0, 4), [0, 200_000, 200_000, 200_000])
    assert.deepEqual(series.counts.slice(0, 4), [0, 1, 1, 2])
  })

  it('projects from today at the recent pace, and stops in the step it gets there', () => {
    const series = goalSeries(row(), asOf)
    const projection = series.projection ?? []
    assert.equal(projection[3], 1_400_000)
    assert.equal(projection.at(-1), 3_000_000)
    assert.ok(projection.slice(4, -1).every((value, i, all) => value !== null && value < 3_000_000 && (i === 0 || value > (all[i - 1] ?? 0))))
    assert.equal(projection.slice(0, 3).filter((value) => value !== null).length, 0)
  })

  it('climbs evenly from set-up to the whole goal on its due date, and not past it', () => {
    const series = goalSeries(row({ goal: { dueDate: '2027-01-31' } }), asOf)
    const even = series.even ?? []
    // Each step holds where it should be by its last day; the left edge starts from what was put by.
    assert.equal(series.start, 800_000)
    assert.ok((even[0] ?? 0) > 800_000 && (even[0] ?? 0) < 1_300_000)
    const dueStep = series.steps.findIndex((step) => step.key === '2027-01')
    assert.equal(even[dueStep], 3_000_000)
    assert.equal(even[dueStep + 1], null)
  })

  it('starts the even pace in the step it was set up in, after moves linked from before', () => {
    const series = goalSeries(row({ since: '2026-06-10', goal: { dueDate: '2027-01-31' } }), asOf)
    const setUp = series.steps.findIndex((step) => step.key === '2026-08')
    assert.equal(series.steps[0]?.key, '2026-06')
    assert.deepEqual(series.even?.slice(0, setUp), [null, null])
    assert.ok((series.even?.[setUp] ?? 0) > 800_000)
  })

  it('goes week by week on a short course, and leaves out the pace once it’s done', () => {
    const done = row({ remaining: 0, current: 3_000_000, reachedOn: '2026-11-20', projectedDate: null, since: '2026-10-01', goal: { createdAt: '2026-10-01', dueDate: '2026-12-31' } })
    const series = goalSeries(done, asOf)
    assert.equal(series.granularity, 'week')
    assert.equal(series.projection, null)
    assert.equal(series.even, null)
  })

  it('has no projection while it isn’t moving', () => {
    assert.equal(goalSeries(row({ pace: 0, projectedDate: null }), asOf).projection, null)
    assert.equal(goalSeries(row({ pace: null, projectedDate: null }), asOf).projection, null)
  })
})
