import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useElementSize } from '~/hooks/useElementSize'
import { addDays, daysBetween, formatMonthShort, formatMonthYearShort, monthKey, monthsBetween, type IsoDate } from '~/lib/dates'
import type { GoalRow } from '~/lib/spending/insights'
import { anchorOf, finishLabel, goalCourse, pickSpot, type CourseMarkId, type Spot } from './goal-course'

const HEIGHT = 76
/** Where the line runs: labels for the finish and the due date sit above it, today and the months below. */
const LINE_Y = 40
const ABOVE_Y = LINE_Y - 20
const BELOW_Y = LINE_Y + 24
const EDGE = 6
/** Rough width of a 12px label, per character; good enough to keep labels apart. */
const CHAR = 6.6
/** Month labels stay this far apart, so a long course reads by its quarters or half-years. */
const TICK_SPACING = 84
/** A mouse this close to the nearest mark still reads it. */
const MOUSE_REACH = 14
/** The tooltip floats this far above the line, clear of the flag. */
const TIP_GAP = 20

type Label = { key: string; x: number; text: string; anchor: 'start' | 'middle' | 'end' }

const boxOf = (l: Label) => {
  const w = l.text.length * CHAR
  const left = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2
  return { left, right: left + w }
}
const overlaps = (a: Label, b: Label) => {
  const p = boxOf(a)
  const q = boxOf(b)
  return p.left < q.right + 8 && q.left < p.right + 8
}

/** A mark's small likeness in the tooltip, drawn exactly like it is on the course. */
function Swatch({ mark }: { mark: CourseMarkId }) {
  const line = (stroke: string, dashed: boolean, opacity = 1) => (
    <line x1={1} x2={17} y1={6} y2={6} stroke={stroke} strokeOpacity={opacity} strokeWidth={2} strokeLinecap={dashed ? 'butt' : 'round'} strokeDasharray={dashed ? '6 4' : undefined} />
  )
  return (
    <svg width={18} height={12} viewBox="0 0 18 12" className="shrink-0 overflow-visible" aria-hidden="true">
      {mark === 'since' && line('var(--color-chart-line)', false)}
      {mark === 'pace' && line('var(--color-chart-line)', true, 0.55)}
      {mark === 'late' && line('var(--color-warning)', true)}
      {mark === 'today' && <circle cx={9} cy={6} r={4} fill="var(--color-chart-line)" stroke="var(--color-card)" strokeWidth={1.5} />}
      {mark === 'due' && <circle cx={9} cy={6} r={4.5} fill="var(--color-card)" stroke="var(--color-foreground-secondary)" strokeWidth={1.5} />}
      {mark === 'finish' && (
        <path d="M6 11.5V0.5H14L12.4 3.4L14 6.3H6" fill="var(--color-card)" stroke="var(--color-chart-line)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      )}
    </svg>
  )
}

/** Which mark is being read, where its tooltip points, and how it was reached. */
type Active = { id: CourseMarkId; x: number; via: 'mouse' | 'touch' | 'key' }

/**
 * A goal's course in time, one quiet line: from when tracking began to the
 * further of its due date and where the pace of the last three months gets it
 * (at least a month past today). Today is a dot, the due date a ring, the
 * finish at this pace a small flag. The stretch from the due date to a later
 * finish is drawn in the warning colour; nothing else is coloured.
 *
 * Every mark explains itself in a tooltip (the app's one tooltip look, as on
 * the pace chart): on hover, on a tap (tap elsewhere to let it go), and from
 * the keyboard, where the course is one stop and the arrow keys walk its
 * marks. The mark being read grows a little. Screen readers hear the course as
 * one sentence, then each mark as the arrows reach it.
 */
export default function GoalCourse({ row, asOf, className = '' }: { row: GoalRow; asOf: IsoDate; className?: string }) {
  const [ref, { width }] = useElementSize<HTMLDivElement>()
  const tipRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Active | null>(null)
  // Where the tooltip sits along the course, so a label it would half cover steps aside for it.
  const [tipSpan, setTipSpan] = useState<{ left: number; right: number } | null>(null)
  // Only what the arrow keys reach is announced; the course's own label covers the rest.
  const [said, setSaid] = useState('')

  const course = goalCourse(row, asOf)
  const { start, end, due, finish } = course
  const span = daysBetween(start, end) - 1
  const x = (date: IsoDate) => EDGE + ((daysBetween(start, date) - 1) / span) * Math.max(0, width - 2 * EDGE)
  const spots: Spot[] = course.marks.map((m) => ({ id: m.id, x1: x(m.from), x2: x(m.shape === 'point' ? m.from : m.to) }))
  const has = (id: CourseMarkId) => course.marks.some((m) => m.id === id)
  const stretchOf = (id: CourseMarkId) => course.marks.find((m) => m.id === id && m.shape === 'stretch')

  // Labels above the line. Each may sit centred on its mark or hang to one side of it; the first
  // arrangement where the finish and the due date stay apart wins, else the due date gives way
  // (the sentence beside the course says it anyway).
  const clamp = (l: Label): Label => {
    const box = boxOf(l)
    if (box.left < 0) return { ...l, x: 0, anchor: 'start' }
    if (box.right > width) return { ...l, x: width, anchor: 'end' }
    return l
  }
  const at = (key: string, date: IsoDate, text: string, anchor: Label['anchor']) =>
    clamp({ key, x: x(date) + (anchor === 'start' ? -4 : anchor === 'end' ? 4 : 0), text, anchor })
  const finishText = finishLabel(course)
  const dueText = due ? `Due ${formatMonthYearShort(monthKey(due))}` : null
  const anchors: Label['anchor'][] = ['middle', 'end', 'start']
  let finishTag: Label | null = finish && finishText ? at('finish', finish, finishText, 'middle') : null
  let dueTag: Label | null = due && dueText ? at('due', due, dueText, 'middle') : null
  if (finish && finishText && due && dueText && finishTag && dueTag && overlaps(finishTag, dueTag)) {
    const fits = anchors
      .flatMap((a) => anchors.map((b) => [at('finish', finish, finishText, a), at('due', due, dueText, b)] as const))
      .find(([f, u]) => !overlaps(f, u))
    ;[finishTag, dueTag] = fits ? [fits[0], fits[1]] : [finishTag, null]
  }
  const above = [finishTag, dueTag].filter((l): l is Label => l !== null)

  // Today below the line, and the months, every one or every few, whichever fits.
  const today = clamp({ key: 'today', x: x(asOf), text: 'Today', anchor: 'middle' })
  const monthWidth = (Math.max(0, width - 2 * EDGE) / span) * 30.44
  const every = [1, 2, 3, 6, 12].find((n) => n * monthWidth >= TICK_SPACING) ?? 12
  const ticks = monthsBetween(addDays(start, 1), end)
    .filter((month) => (Number(month.slice(5, 7)) - 1) % every === 0)
    .map((month, i): Label => {
      const text = every === 12 ? month.slice(0, 4) : i === 0 || month.endsWith('-01') ? formatMonthYearShort(month) : formatMonthShort(month)
      return { key: month, x: x(`${month}-01`), text, anchor: 'middle' }
    })
    .filter((t) => {
      const box = boxOf(t)
      // A month right beside "Today" would read as its label: it gives way, with room to spare.
      return box.left >= 0 && box.right <= width && !overlaps(t, today) && Math.abs(t.x - today.x) > 44
    })

  // The mark being read, if it's still drawn (the goal may have moved on since).
  const shown = active ? course.marks.find((m) => m.id === active.id) : undefined
  const on = (id: CourseMarkId) => shown?.id === id

  const show = (id: CourseMarkId | null, via: Active['via'], px?: number) => {
    const spot = id && spots.find((s) => s.id === id)
    setActive(spot ? { id: spot.id, x: anchorOf(spot, px), via } : null)
  }

  const localX = (event: PointerEvent<HTMLDivElement>) => event.clientX - event.currentTarget.getBoundingClientRect().left

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') {
      // A finger lands on the course: the nearest mark, and it follows the finger sideways.
      const px = localX(event)
      show(pickSpot(spots, px), 'touch', px)
    } else {
      const px = localX(event)
      show(pickSpot(spots, px, MOUSE_REACH), 'mouse', px)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const ids = course.marks.map((m) => m.id)
    const i = shown ? ids.indexOf(shown.id) : -1
    const next: Record<string, CourseMarkId | undefined> = {
      ArrowRight: ids[i < 0 ? 0 : Math.min(ids.length - 1, i + 1)],
      ArrowLeft: ids[i < 0 ? ids.length - 1 : Math.max(0, i - 1)],
      Home: ids[0],
      End: ids.at(-1),
    }
    if (event.key in next) {
      event.preventDefault()
      const id = next[event.key]
      const mark = course.marks.find((m) => m.id === id)
      if (!mark) return
      show(mark.id, 'key')
      setSaid(`${mark.title}: ${mark.detail}`)
    } else if (event.key === 'Escape' && shown) {
      setActive(null)
      setSaid('')
    }
  }

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    // Reached with the keyboard: show where today sits, so the arrows have somewhere to start.
    if (event.currentTarget.matches(':focus-visible')) show('today', 'key')
  }

  // A tap shows a tooltip until the next tap somewhere else.
  const touched = active?.via === 'touch'
  useEffect(() => {
    if (!touched) return
    const away = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [touched, ref])

  // Centred over the mark, kept inside the course: placed before paint, once its width is known.
  useLayoutEffect(() => {
    const tip = tipRef.current
    if (!tip || !active) return
    const w = tip.offsetWidth
    const left = Math.round(Math.min(Math.max(0, active.x - w / 2), Math.max(0, width - w)))
    tip.style.left = `${left}px`
    setTipSpan((span) => (span?.left === left && span.right === left + w ? span : { left, right: left + w }))
  }, [active, width, shown?.id])

  // A label above the line that the tooltip would sit on fades while it shows (the tooltip says it anyway).
  const covered = (l: Label) => {
    if (!shown || !tipSpan) return false
    const box = boxOf(l)
    return box.left < tipSpan.right + 4 && tipSpan.left - 4 < box.right
  }

  /** The mark being read grows a little: points from their middle, the flag from its foot. */
  const grow = (id: CourseMarkId, origin = 'center'): CSSProperties => ({
    transformBox: 'fill-box',
    transformOrigin: origin,
    transform: on(id) ? 'scale(1.35)' : 'scale(1)',
  })
  const thicken = (id: CourseMarkId): CSSProperties => ({ strokeWidth: on(id) ? 3.25 : 2 })
  const motion = 'transition-[transform,stroke-width] duration-150 ease-out motion-reduce:transition-none'

  const pace = stretchOf('pace')
  const late = stretchOf('late')

  return (
    <div className={className}>
      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-label={`${row.goal.name}, in time: ${course.sentence}. Use the arrow keys to read each mark.`}
        // pan-y: a sideways finger moves along the marks; an up-and-down one still scrolls the page.
        className="relative w-full touch-pan-y rounded-control select-none focus-visible:outline-offset-4"
        style={{ height: HEIGHT }}
        onPointerMove={onPointer}
        onPointerDown={(event) => event.pointerType !== 'mouse' && onPointer(event)}
        onPointerLeave={(event) => event.pointerType !== 'touch' && setActive(null)}
        onPointerCancel={(event) => event.pointerType === 'touch' && setActive(null)}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={() => {
          setActive(null)
          setSaid('')
        }}
      >
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
        {width > 0 && (
          <svg width={width} height={HEIGHT} className="absolute inset-0 block overflow-visible" aria-hidden="true">
            {/* The whole stretch, faint; the time already gone, solid. */}
            <line x1={x(start)} x2={x(end)} y1={LINE_Y} y2={LINE_Y} stroke="var(--color-chart-axis)" strokeWidth={1.5} strokeLinecap="round" />
            {ticks.map((t) => (
              <line key={`tick-${t.key}`} x1={t.x} x2={t.x} y1={LINE_Y - 3} y2={LINE_Y + 3} stroke="var(--color-chart-axis)" strokeWidth={1} />
            ))}
            {has('since') && (
              <line
                x1={x(start)}
                x2={x(asOf)}
                y1={LINE_Y}
                y2={LINE_Y}
                stroke="var(--color-chart-line)"
                strokeLinecap="round"
                className={motion}
                style={thicken('since')}
              />
            )}
            {/* At this pace from today: up to the due date when that's sooner, and the warning colour takes it from there. */}
            {pace && (
              <line
                x1={x(pace.from)}
                x2={x(pace.to)}
                y1={LINE_Y}
                y2={LINE_Y}
                stroke="var(--color-chart-line)"
                strokeOpacity={on('pace') ? 0.8 : 0.55}
                strokeDasharray="6 4"
                className={motion}
                style={thicken('pace')}
              />
            )}
            {late && (
              <line
                x1={x(late.from)}
                x2={x(late.to)}
                y1={LINE_Y}
                y2={LINE_Y}
                stroke="var(--color-warning)"
                strokeDasharray="6 4"
                className={motion}
                style={thicken('late')}
              />
            )}

            {due && (
              <circle
                cx={x(due)}
                cy={LINE_Y}
                r={5}
                fill="var(--color-page)"
                stroke="var(--color-foreground-secondary)"
                strokeWidth={1.5}
                className={motion}
                style={grow('due')}
              />
            )}
            {finish && (
              // A small flag planted on the line.
              <g transform={`translate(${x(finish)} ${LINE_Y})`}>
                <path
                  d="M0 0V-15M0 -15H8.5L6.5 -11.5L8.5 -8H0"
                  fill="var(--color-page)"
                  stroke="var(--color-chart-line)"
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className={motion}
                  style={grow('finish', 'left bottom')}
                />
              </g>
            )}
            <circle
              cx={x(asOf)}
              cy={LINE_Y}
              r={4.5}
              fill="var(--color-chart-line)"
              stroke="var(--color-page)"
              strokeWidth={2}
              className={motion}
              style={grow('today')}
            />

            {above.map((l) => (
              <text
                key={l.key}
                x={l.x}
                y={ABOVE_Y}
                textAnchor={l.anchor}
                style={{ opacity: covered(l) ? 0 : 1 }}
                className="fill-foreground-secondary text-xs transition-opacity duration-150 motion-reduce:transition-none"
              >
                {l.text}
              </text>
            ))}
            <text x={today.x} y={BELOW_Y} textAnchor={today.anchor} className="fill-ink text-xs">
              {today.text}
            </text>
            {ticks.map((t) => (
              <text key={t.key} x={t.x} y={BELOW_Y} textAnchor={t.anchor} className="num fill-foreground-muted text-[11px]">
                {t.text}
              </text>
            ))}
          </svg>
        )}

        {/* The same words the arrow keys announce, so this stays out of the accessibility tree. */}
        {shown && active && width > 0 && (
          <div
            ref={tipRef}
            aria-hidden="true"
            className="pointer-events-none absolute z-10 w-max max-w-64 rounded-control border border-border-light bg-card px-3 py-2 shadow-[var(--shadow-pop)]"
            style={{ bottom: HEIGHT - LINE_Y + TIP_GAP, left: active.x }}
          >
            <p className="text-xs text-foreground-secondary">{shown.title}</p>
            <p className="mt-1 flex items-center gap-2 text-sm text-ink">
              <Swatch mark={shown.id} />
              <span className="num">{shown.detail}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
