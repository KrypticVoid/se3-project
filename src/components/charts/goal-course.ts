import { addDays, addMonths, daysBetween, formatDay, formatDayYear, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import type { GoalRow } from '~/lib/spending/insights'

/** The marks a goal's course can draw. */
export type CourseMarkId = 'since' | 'today' | 'pace' | 'due' | 'late' | 'finish'

export type CourseMark = {
  id: CourseMarkId
  /** A point sits at `from`; a stretch runs from `from` to `to` (always later). */
  shape: 'point' | 'stretch'
  from: IsoDate
  to: IsoDate
  /** What the mark is, e.g. "At your recent pace". */
  title: string
  /** What it says, e.g. "About R 993 a month". */
  detail: string
}

export type Course = {
  start: IsoDate
  end: IsoDate
  due: IsoDate | null
  /** Where the pace gets it (or where it got there); null when there's no telling. */
  finish: IsoDate | null
  done: boolean
  saving: boolean
  /** Only the marks that are drawn, in the order the eye meets them along the line. */
  marks: CourseMark[]
  /** The whole course in one sentence, for screen readers. */
  sentence: string
}

/** When two marks sit at the same spot, the one named first comes first. */
const ORDER: CourseMarkId[] = ['since', 'today', 'pace', 'due', 'late', 'finish']

/** "4 months", "1 month", "2 years": how far past the due date the pace runs. */
export function lateBy(due: IsoDate, finish: IsoDate): string {
  const months = Math.max(1, Math.round(daysBetween(due, finish) / 30.44))
  if (months >= 24 && months % 12 === 0) return `${months / 12} years`
  return months === 1 ? '1 month' : `${months} months`
}

/**
 * A goal's course in time: from when tracking began to the further of its due
 * date and where the pace of the last three months gets it (at least a month
 * past today, and never under two months in all). The time already gone is
 * solid; from today the pace runs dashed to the finish, and any stretch past
 * the due date is a warning. A goal that has only just started, or isn't
 * moving, is never called late before its date: it simply has no finish yet.
 */
export function goalCourse(row: GoalRow, asOf: IsoDate): Course {
  const saving = row.goal.kind === 'save'
  const done = row.remaining <= 0
  const start = row.since < asOf ? row.since : asOf
  const due = row.goal.dueDate ?? null
  const finish = done ? row.reachedOn : row.projectedDate
  let end = [due, finish, addMonths(asOf, 1)].filter((d): d is IsoDate => d !== null).sort().at(-1)!
  if (daysBetween(start, end) < 60) end = addDays(start, 59)

  const moving = row.pace !== null && row.pace > 0
  const late = !done && due !== null && (asOf > due || (finish !== null ? finish > due : moving))
  // The warning takes over at the due date, or from today once that's gone.
  const lateFrom = due !== null && due > asOf ? due : asOf
  const lateTo = finish ?? end
  const paceTo = done || !finish ? null : late ? lateFrom : finish

  const marks: CourseMark[] = []
  const point = (id: CourseMarkId, at: IsoDate, title: string, detail: string) => marks.push({ id, shape: 'point', from: at, to: at, title, detail })
  const stretch = (id: CourseMarkId, from: IsoDate, to: IsoDate, title: string, detail: string) =>
    marks.push({ id, shape: 'stretch', from, to, title, detail })

  if (start < asOf) stretch('since', start, asOf, 'Since you started', formatDayYear(start))
  point('today', asOf, 'Today', formatDayYear(asOf))
  if (paceTo && paceTo > asOf) {
    stretch('pace', asOf, paceTo, 'At your recent pace', moving ? `About ${formatMoneyWhole(row.pace!)} a month` : 'Not moving yet')
  }
  if (late && due && lateTo > lateFrom) {
    const detail = finish
      ? `${lateBy(due, finish)} late at this pace`
      : moving
        ? 'More than ten years away at this pace'
        : 'No finish date at this pace yet'
    stretch('late', lateFrom, lateTo, 'Past the due date', detail)
  }
  if (due) point('due', due, 'Due', formatDayYear(due))
  if (finish) {
    if (done) point('finish', finish, saving ? 'Reached' : 'Paid off', formatDayYear(finish))
    else point('finish', finish, saving ? 'Ready at this pace' : 'Paid off at this pace', `Around ${formatMonthYearShort(monthKey(finish))}`)
  }

  // Points at their day, stretches at their middle, so the arrow keys follow the eye.
  const anchor = (m: CourseMark) => daysBetween(start, m.from) + (m.shape === 'stretch' ? (daysBetween(m.from, m.to) - 1) / 2 : 0)
  marks.sort((a, b) => anchor(a) - anchor(b) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id))

  const sentence = [
    `Tracking since ${formatDayYear(start)}`,
    `today is ${formatDayYear(asOf)}`,
    finish
      ? done
        ? `${saving ? 'reached' : 'paid off'} on ${formatDayYear(finish)}`
        : `at this pace, ${saving ? 'ready' : 'paid off'} around ${formatMonthYearShort(monthKey(finish))}`
      : 'no finish date at this pace yet',
    due ? `due ${formatDayYear(due)}` : null,
  ]
    .filter(Boolean)
    .join('; ')

  return { start, end, due, finish, done, saving, marks, sentence }
}

/** The label above the flag: "At this pace · Mar 2029", "Reached 12 Nov". */
export function finishLabel(course: Course): string | null {
  if (!course.finish) return null
  return course.done
    ? `${course.saving ? 'Reached' : 'Paid off'} ${formatDay(course.finish)}`
    : `At this pace · ${formatMonthYearShort(monthKey(course.finish))}`
}

/** A mark where it's drawn, in pixels along the line; a point has x1 === x2. */
export type Spot = { id: CourseMarkId; x1: number; x2: number }

/** A point wins anywhere within this many pixels of it: easier to land on than the line between. */
export const POINT_REACH = 10

/**
 * The mark under the pointer at `px`: the closest point within reach, else the
 * stretch it's over, else the nearest mark if that's within `reach` (a mouse
 * gets a few pixels; a finger tapping the course always gets the nearest one).
 */
export function pickSpot(spots: Spot[], px: number, reach = Number.POSITIVE_INFINITY): CourseMarkId | null {
  const distance = (s: Spot) => (px < s.x1 ? s.x1 - px : px > s.x2 ? px - s.x2 : 0)
  let best: Spot | null = null
  for (const s of spots) {
    if (s.x1 !== s.x2) continue
    if (distance(s) <= POINT_REACH && (!best || distance(s) < distance(best))) best = s
  }
  if (best) return best.id
  const under = spots.find((s) => s.x1 !== s.x2 && distance(s) === 0)
  if (under) return under.id
  // Nearest of all, a point first where they tie (a stretch ends where its point sits).
  for (const s of [...spots].sort((a, b) => Number(a.x1 !== a.x2) - Number(b.x1 !== b.x2))) if (!best || distance(s) < distance(best)) best = s
  return best && distance(best) <= reach ? best.id : null
}

/** Where a mark's tooltip points: a point's spot; on a stretch, the pointer (kept on it) or else its middle. */
export function anchorOf(spot: Spot, px?: number): number {
  if (px === undefined) return (spot.x1 + spot.x2) / 2
  return Math.min(spot.x2, Math.max(spot.x1, px))
}
