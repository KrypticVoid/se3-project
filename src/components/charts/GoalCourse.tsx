import { useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useDismiss } from '~/hooks/useDismiss'
import { useElementSize } from '~/hooks/useElementSize'
import { addDays, daysBetween, formatMonthShort, formatMonthYearShort, monthKey, monthsBetween, type IsoDate } from '~/lib/dates'
import type { GoalRow } from '~/lib/spending/insights'
import { ChartTooltip } from './ChartTooltip'
import { CourseMarkSwatch } from './CourseMarkSwatch'
import { anchorOf, finishLabel, goalCourse, pickSpot, type CourseMarkId, type Spot } from './goal-course'

const HEIGHT = 76
// Labels for the finish and the due date sit above the line; today and the months below.
const LINE_Y = 40
const ABOVE_Y = LINE_Y - 20
const BELOW_Y = LINE_Y + 24
const EDGE = 6
// Rough width of a 12px label per character; good enough to keep labels apart.
const CHAR = 6.6
// Month labels stay this far apart, so a long course reads by its quarters or half-years.
const TICK_SPACING = 84
const MOUSE_REACH = 14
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

type Active = { id: CourseMarkId; x: number; via: 'mouse' | 'touch' | 'key' }

/** A goal's course in time on one line; each mark explains itself on hover, tap or the arrow keys. */
export function GoalCourse({ row, asOf, className = '' }: { row: GoalRow; asOf: IsoDate; className?: string }) {
  const [ref, { width }] = useElementSize<HTMLDivElement>()
  const tipRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Active | null>(null)
  // Where the tooltip sits, so a label it would half cover fades for it.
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

  // The first arrangement that keeps the finish and due labels apart wins; else the due date gives way.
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

  // The mark being read, if it's still drawn: the goal may have moved on since.
  const shown = active ? course.marks.find((m) => m.id === active.id) : undefined
  const on = (id: CourseMarkId) => shown?.id === id

  const show = (id: CourseMarkId | null, via: Active['via'], px?: number) => {
    const spot = id && spots.find((s) => s.id === id)
    setActive(spot ? { id: spot.id, x: anchorOf(spot, px), via } : null)
  }

  const localX = (event: PointerEvent<HTMLDivElement>) => event.clientX - event.currentTarget.getBoundingClientRect().left

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') {
      // A finger reads the nearest mark, following it sideways.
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
    // From the keyboard, start at today, so the arrows have somewhere to begin.
    if (event.currentTarget.matches(':focus-visible')) show('today', 'key')
  }

  // A tap shows a tooltip until the next tap somewhere else.
  useDismiss(active?.via === 'touch', [ref], () => setActive(null), { capture: true })

  // Centred over the mark and kept inside the course, placed before paint once its width is known.
  useLayoutEffect(() => {
    const tip = tipRef.current
    if (!tip || !active) return
    const w = tip.offsetWidth
    const left = Math.round(Math.min(Math.max(0, active.x - w / 2), Math.max(0, width - w)))
    tip.style.left = `${left}px`
    setTipSpan((span) => (span?.left === left && span.right === left + w ? span : { left, right: left + w }))
  }, [active, width, shown?.id])

  const covered = (l: Label) => {
    if (!shown || !tipSpan) return false
    const box = boxOf(l)
    return box.left < tipSpan.right + 4 && tipSpan.left - 4 < box.right
  }

  // Points grow from their middle, the flag from its foot.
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
            {/* Up to the due date when that's sooner; the warning colour takes it from there. */}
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

        {/* The arrow keys announce the same words, so this stays out of the accessibility tree. */}
        {shown && active && width > 0 && (
          <ChartTooltip ref={tipRef} hidden title={shown.title} style={{ bottom: HEIGHT - LINE_Y + TIP_GAP, left: active.x }}>
            <p className="mt-1 flex items-center gap-2 text-sm text-ink">
              <CourseMarkSwatch mark={shown.id} />
              <span className="num">{shown.detail}</span>
            </p>
          </ChartTooltip>
        )}
      </div>
    </div>
  )
}
