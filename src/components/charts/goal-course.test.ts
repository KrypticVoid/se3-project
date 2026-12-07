import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GoalRow } from '~/lib/spending/insights'
import type { Goal } from '~/lib/spending/schema'
import { anchorOf, finishLabel, goalCourse, lateBy, pickSpot, POINT_REACH, type Spot } from './goal-course'

const asOf = '2026-11-30'
/** Money is written with non-breaking spaces; the expected strings use plain ones. */
const plain = (text: string | undefined) => text?.replace(/[\u00a0\u202f]/g, ' ')

function goal(overrides: Omit<Partial<GoalRow>, 'goal'> & { goal?: Partial<Goal> } = {}): GoalRow {
  const g: Goal = { id: 'g1', name: 'New laptop', kind: 'save', target: 3_000_000, startAmount: 0, createdAt: '2026-08-01', ...overrides.goal }
  const { goal: _goal, ...rest } = overrides
  return {
    goal: g,
    current: 300_000,
    progress: 0.1,
    remaining: 2_700_000,
    thisMonth: 100_000,
    monthlyNeeded: null,
    status: 'open',
    lastActivity: null,
    since: g.createdAt,
    pace: 99_300,
    projectedDate: '2029-03-01',
    reachedOn: null,
    interest: null,
    ...rest,
  }
}

const ids = (row: GoalRow) => goalCourse(row, asOf).marks.map((m) => m.id)
const mark = (row: GoalRow, id: string) => goalCourse(row, asOf).marks.find((m) => m.id === id)

describe('goal course marks', () => {
  it('names every stretch and point of a late goal, in the order the eye meets them', () => {
    const row = goal({ goal: { dueDate: '2027-03-31' } })
    assert.deepEqual(ids(row), ['since', 'today', 'pace', 'due', 'late', 'finish'])
    assert.deepEqual(mark(row, 'since'), { id: 'since', shape: 'stretch', from: '2026-08-01', to: asOf, title: 'Since you started', detail: '1 Aug 2026' })
    assert.equal(mark(row, 'today')?.detail, '30 Nov 2026')
    // The pace runs to the due date; the warning takes it from there to the finish.
    assert.deepEqual([mark(row, 'pace')?.from, mark(row, 'pace')?.to], [asOf, '2027-03-31'])
    assert.equal(plain(mark(row, 'pace')?.detail), 'About R 993 a month')
    assert.deepEqual([mark(row, 'late')?.from, mark(row, 'late')?.to], ['2027-03-31', '2029-03-01'])
    assert.equal(mark(row, 'late')?.title, 'Past the due date')
    assert.equal(mark(row, 'late')?.detail, '23 months late at this pace')
    assert.equal(mark(row, 'due')?.detail, '31 Mar 2027')
    assert.deepEqual([mark(row, 'finish')?.title, mark(row, 'finish')?.detail], ['Ready at this pace', 'Around Mar 2029'])
  })

  it('has no warning when the pace gets there before the due date', () => {
    const row = goal({ goal: { dueDate: '2029-12-31' } })
    assert.deepEqual(ids(row), ['since', 'today', 'pace', 'finish', 'due'])
    assert.equal(mark(row, 'pace')?.to, '2029-03-01')
  })

  it('reads a debt as paid off', () => {
    const row = goal({ goal: { kind: 'debt' } })
    assert.equal(mark(row, 'finish')?.title, 'Paid off at this pace')
    assert.equal(finishLabel(goalCourse(row, asOf)), 'At this pace · Mar 2029')
  })

  it('never calls a goal that has only just started late before its date', () => {
    const fresh = goal({ goal: { dueDate: '2026-12-20', createdAt: asOf }, pace: null, projectedDate: null })
    assert.deepEqual(ids(fresh), ['today', 'due'])
    const still = goal({ goal: { dueDate: '2026-12-20' }, pace: 0, projectedDate: null })
    assert.deepEqual(ids(still), ['since', 'today', 'due'])
    assert.equal(goalCourse(still, asOf).sentence.includes('no finish date at this pace yet'), true)
  })

  it('warns from today once the due date has gone', () => {
    const row = goal({ goal: { dueDate: '2026-10-31' }, projectedDate: '2027-06-10' })
    assert.deepEqual(ids(row), ['since', 'due', 'today', 'late', 'finish'])
    assert.deepEqual([mark(row, 'late')?.from, mark(row, 'late')?.to], [asOf, '2027-06-10'])
    assert.equal(mark(row, 'late')?.detail, '7 months late at this pace')
    // Past due with no finish in sight: a month of warning, and it says so.
    const stuck = goal({ goal: { dueDate: '2026-10-31' }, pace: 0, projectedDate: null })
    assert.equal(mark(stuck, 'late')?.detail, 'No finish date at this pace yet')
  })

  it('shows where a finished goal got there, with no pace ahead', () => {
    const row = goal({ remaining: 0, current: 3_000_000, reachedOn: '2026-11-12', projectedDate: null })
    assert.deepEqual(ids(row), ['since', 'finish', 'today'])
    assert.deepEqual([mark(row, 'finish')?.title, mark(row, 'finish')?.detail], ['Reached', '12 Nov 2026'])
    assert.equal(finishLabel(goalCourse(row, asOf)), 'Reached 12 Nov')
    const paid = goal({ goal: { kind: 'debt' }, remaining: 0, reachedOn: '2026-11-12', projectedDate: null })
    assert.equal(mark(paid, 'finish')?.title, 'Paid off')
  })

  it('always spans at least two months and runs a month past today', () => {
    const course = goalCourse(goal({ goal: { createdAt: '2026-11-25' }, pace: null, projectedDate: null }), asOf)
    assert.equal(course.start, '2026-11-25')
    assert.equal(course.end, '2027-01-23')
    assert.equal(goalCourse(goal({ projectedDate: null, pace: 0 }), asOf).end, '2026-12-30')
  })

  it('counts lateness in months, or whole years when it comes to that', () => {
    assert.equal(lateBy('2027-03-31', '2027-04-20'), '1 month')
    assert.equal(lateBy('2027-03-31', '2029-03-01'), '23 months')
    assert.equal(lateBy('2027-03-31', '2029-03-20'), '2 years')
    assert.equal(lateBy('2027-01-01', '2029-01-01'), '2 years')
  })
})

describe('picking a mark on the course', () => {
  // since 6–200, today 200, pace 200–320, due 320, late 320–600, finish 600.
  const spots: Spot[] = [
    { id: 'since', x1: 6, x2: 200 },
    { id: 'today', x1: 200, x2: 200 },
    { id: 'pace', x1: 200, x2: 320 },
    { id: 'due', x1: 320, x2: 320 },
    { id: 'late', x1: 320, x2: 600 },
    { id: 'finish', x1: 600, x2: 600 },
  ]

  it('prefers a point within reach over the line beside it', () => {
    assert.equal(pickSpot(spots, 200 + POINT_REACH), 'today')
    assert.equal(pickSpot(spots, 316), 'due')
    assert.equal(pickSpot(spots, 605), 'finish')
  })

  it('reads the stretch under the pointer between points', () => {
    assert.equal(pickSpot(spots, 100), 'since')
    assert.equal(pickSpot(spots, 260), 'pace')
    assert.equal(pickSpot(spots, 450), 'late')
  })

  it('gives a mouse a few pixels past the ends, and a finger always the nearest', () => {
    assert.equal(pickSpot(spots, 625, 14), null)
    assert.equal(pickSpot(spots, 625), 'finish')
    assert.equal(pickSpot(spots, 0, 14), 'since')
  })

  it('points a stretch tooltip at the pointer, kept on the stretch, or at its middle', () => {
    assert.equal(anchorOf(spots[4]!, 450), 450)
    assert.equal(anchorOf(spots[4]!, 700), 600)
    assert.equal(anchorOf(spots[4]!), 460)
    assert.equal(anchorOf(spots[1]!, 230), 200)
  })
})
