import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAskOrora } from '~/components/ai/AskOrora'
import { useAiRead, type ReadView } from '~/components/ai/useAiRead'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import PaceLine, { bucketLabel, LineKey, type PlotLine } from '~/components/charts/PaceLine'
import { LinePicker } from '~/components/dashboard/LinePicker'
import { useQuickAdd } from '~/components/dashboard/QuickAdd'
import { QUICK_ADD_KINDS } from '~/components/dashboard/quick-add-flow'
import { Icon, type IconName } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { addDays, formatDay, formatWeekday } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatMoneyWholeOrCents, formatPercent, formatSignedMoneyWhole } from '~/lib/money'
import { setPreferences, usePreferences } from '~/lib/preferences'
import { CATEGORY_LABELS, type SpendingCategory } from '~/lib/spending/categories'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { ChartLine, Dashboard, Delta, Insight, InsightTone } from '~/lib/spending/insights'
import { goalWords } from '~/lib/spending/plan-words'
import { TONE_TEXT } from './plan/PlanList'
import { assignSlots, kindOf, lineMeta, listLabels, parseLines, type LineId, type Slot } from '~/lib/spending/lines'
import type { Granularity } from '~/lib/spending/periods'
import type { Period } from '~/lib/spending/schema'
import { cardLink, EmptyState } from './parts'
import { StatementDialog } from '~/components/banking/StatementDialog'
import Illustration from '~/components/ui/Illustration'

type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }

/**
 * Height of the chart and of its table view: wider than tall, the way a line
 * over time reads best, and a little taller on tall screens. Phones with the
 * browser's toolbars showing get a shorter one, so it stays on the first screen.
 */
const CHART_HEIGHT = 'h-48 phone-short:h-28 lg:h-[clamp(8rem,calc(30.5vh-6.67rem),26rem)] lg:short:h-32'

/** What the two lines are called, by period. */
const LINE_NAMES: Record<Period, { current: string; previous: string }> = {
  'this-month': { current: 'This month', previous: 'Last month' },
  'last-month': { current: 'Last month', previous: 'Month before' },
  '3m': { current: 'These 3 months', previous: 'The 3 before' },
  '6m': { current: 'These 6 months', previous: 'The 6 before' },
  '12m': { current: 'These 12 months', previous: 'The 12 before' },
}

/**
 * A quiet section label, with an optional control at the end of the line.
 * `hideTitle` keeps the label for screen readers only (a phone story's tab
 * already names it); the control, if any, then starts the line.
 */
function PaneHeading({ id, children, action, hideTitle = false }: { id?: string; children: ReactNode; action?: ReactNode; hideTitle?: boolean }) {
  if (hideTitle && !action) {
    return (
      <h2 id={id} className="sr-only">
        {children}
      </h2>
    )
  }
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className={hideTitle ? 'sr-only' : 'pane-title'}>
        {children}
      </h2>
      {action && <div className="flex shrink-0 items-center gap-3">{action}</div>}
    </div>
  )
}

/* ----------------------------------------------------------- at a glance */

/** "25% more than the same days last month": the words carry the meaning, the colour only echoes it. */
function ChangeSentence({ d }: { d: Dashboard }) {
  const change = d.totals.spent.change
  const className = 'mt-2 text-[0.9375rem] text-foreground-secondary lg:short:mt-1.5'
  if (change === null) return <p className={className}>Nothing earlier to compare with yet.</p>
  const against = d.period === 'this-month' ? 'the same days last month' : d.window.previousLabel
  if (Math.abs(change) < 0.005) return <p className={className}>About the same as {against}.</p>
  const up = change > 0
  return (
    <p className={className}>
      <span className={`font-medium ${up ? 'text-danger-text' : 'text-success-text'}`}>
        {formatPercent(Math.abs(change))} {up ? 'more' : 'less'}
      </span>{' '}
      than {against}
    </p>
  )
}

/** "4% more", "2% less" or "About the same", against the same comparison as the headline. */
function changeNote(delta: Delta) {
  if (delta.change === null) return null
  if (Math.abs(delta.change) < 0.005) return 'About the same'
  return `${formatPercent(Math.abs(delta.change))} ${delta.change > 0 ? 'more' : 'less'}`
}

/**
 * A period with nothing in it (older months have data, this one doesn't yet):
 * one calm sentence instead of "R 0" and "100% less" under every figure.
 */
function quietSentence(d: Dashboard) {
  if (d.period === 'this-month') return 'Nothing spent this month yet.'
  if (d.period === 'last-month') return `Nothing spent in ${d.window.label}.`
  const label = PERIOD_OPTIONS.find((p) => p.id === d.period)?.label.toLowerCase() ?? d.window.label
  return `Nothing spent in the ${label}.`
}

/**
 * The period in one frosted band: what was spent and how that compares on the
 * left, the four figures behind it on the right. Phones (`compact`) carry the
 * period picker in the band's header and keep the four figures behind a quiet
 * "More figures", so the first screen is the total, one sentence and the chart.
 */
export function Glance({ dashboard: d, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [more, setMore] = useState(false)
  const statsId = useId()
  const t = d.totals
  const spent = t.spent.current
  const recurring = Math.min(d.series.recurring, spent)
  const quiet = d.transactions.length === 0
  const stats = [
    { label: 'Money in', value: formatMoneyWhole(t.income.current), note: changeNote(t.income) },
    { label: 'Per day', value: formatMoneyWhole(t.dailyAverage.current), note: changeNote(t.dailyAverage) },
    { label: 'Purchases', value: formatCount(t.purchases.current), note: changeNote(t.purchases) },
    { label: 'Recurring', value: formatMoneyWhole(recurring), note: spent > 0 ? `${formatPercent(recurring / spent)} of spending` : null },
  ]

  return (
    <section
      aria-labelledby="glance-title"
      className={`glass flex-col px-5 py-4 phone-short:py-3.5 sm:px-7 sm:py-5 lg:py-4 lg:short:py-3 ${className}`}
    >
      {compact ? (
        // "Spent [this month ▾]" reads on into the total below it.
        <div className="-mt-1.5 flex items-center justify-between gap-3">
          <h2 id="glance-title" className="sr-only">
            At a glance, {d.window.label}
          </h2>
          <PeriodPicker lead={quiet ? 'Showing' : 'Spent'} className="min-w-0" />
          {!quiet && (
            <button
              type="button"
              aria-expanded={more}
              aria-controls={statsId}
              onClick={() => setMore((open) => !open)}
              className="-mr-2 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-control px-2 text-sm text-foreground-secondary hover:text-ink"
            >
              More figures
              <Icon name="chevron-down" className={`size-4 transition-transform ${more ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h2 id="glance-title" className="pane-title">
            At a glance
          </h2>
          <p className="text-sm text-foreground-muted">{d.window.label}</p>
        </div>
      )}

      {quiet ? (
        <p className={`${compact ? 'mt-2' : 'mt-3 lg:short:mt-2'} font-display text-[1.375rem] leading-snug font-normal text-ink`}>
          {quietSentence(d)}
        </p>
      ) : (
        <div
          className={`${compact ? 'mt-1' : 'mt-3'} grid gap-y-5 lg:grid-cols-[minmax(0,auto)_1px_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:short:mt-2 xl:gap-x-14`}
        >
          <div className="min-w-0">
            <p className={`text-sm text-foreground-muted ${compact ? 'sr-only' : ''}`}>Spent</p>
            <p className="mt-1 font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
              {formatMoneyWhole(spent)}
            </p>
            <ChangeSentence d={d} />
          </div>
          <span aria-hidden="true" className="hidden h-20 w-px bg-border-light lg:block" />
          <dl id={statsId} hidden={compact && !more} className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="min-w-0">
                <dt className="text-sm text-foreground-muted">{s.label}</dt>
                <dd className="num mt-1 text-xl whitespace-nowrap text-ink">{s.value}</dd>
                {s.note && <dd className="mt-0.5 truncate text-xs text-foreground-muted">{s.note}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------ the chart */

const STEP_NAMES: Record<Granularity, string> = { day: 'Day', week: 'Week', month: 'Month' }

/** The table's "what this step added" column for a lone running total; spending lines say Spent. */
const STEP_HEADINGS: Partial<Record<LineId, string>> = { in: 'Received', left: 'Net', 'paid-debt': 'Paid', 'saved-in': 'Saved' }

/**
 * Which lines the chart follows: a ?lines= link if there is one, otherwise the
 * choice last made on this device, kept to the lines this period can draw
 * (all spending when none of them can). Each line keeps its colour while it
 * stays on the chart.
 */
function useChartLines(d: Dashboard) {
  const { chartLines } = usePreferences()
  const { lines: linked } = useSearch({ strict: false })
  const navigate = useNavigate()
  const drawable = (ids: LineId[]) => ids.filter((id) => d.series.lines[id])
  const fromLink = linked === undefined ? [] : drawable(parseLines(linked, []))
  const remembered = drawable(chartLines)
  const ids: LineId[] = fromLink.length ? fromLink : remembered.length ? remembered : ['spent']
  const key = ids.join(',')
  const slotsRef = useRef<Partial<Record<LineId, Slot>>>({})
  const slots = useMemo(() => (slotsRef.current = assignSlots(slotsRef.current, key.split(',') as LineId[])), [key])

  function choose(next: LineId[]) {
    setPreferences({ chartLines: next })
    // A link's choice gives way to the customer's own, which is remembered instead.
    if (linked !== undefined) {
      void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, lines: undefined }), replace: true })
    }
  }
  return { ids, slots, choose }
}

type LegendItem = { key: string; text: string; slot?: Slot; previous?: boolean }

/** What each line is. Beside the heading from small screens up; on phones, one quiet line under the chart. */
function PaceLegend({ items, className = '' }: { items: LegendItem[]; className?: string }) {
  return (
    <ul
      className={`min-w-0 items-center gap-4 text-xs text-foreground-secondary ${className}`}
      aria-label="Lines"
      data-lines={items.length > 1 && !items.some((item) => item.previous) ? 'many' : undefined}
    >
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0 items-center gap-1.5">
          {item.previous ? <LineKey tone="previous" /> : <LineKey slot={item.slot} />}
          <span className={`truncate ${items.length === 1 ? 'max-w-72' : 'max-w-36'}`}>{item.text}</span>
        </li>
      ))}
    </ul>
  )
}

/** "R 2 660 less since 31 Oct": how a lone balance moved across the chart. */
function balanceMove(line: ChartLine, d: Dashboard) {
  const first = line.values.findIndex((v) => v !== null)
  const last = line.values.length - 1 - [...line.values].reverse().findIndex((v) => v !== null)
  const base = line.start ?? line.values[first] ?? null
  const now = line.values[last] ?? null
  // Tracking began at the last step: nothing has moved yet.
  if (base === null || now === null || (line.start === null && first === last)) return null
  const day = formatDay(line.start !== null ? addDays(d.window.chart.from, -1) : (line.since ?? d.series.buckets[first]!.to))
  const change = now - base
  if (change === 0) return `no change since ${day}`
  return `${formatMoneyWholeOrCents(Math.abs(change))} ${change < 0 ? 'less' : 'more'} since ${day}`
}

type Column = { key: string; header: ReactNode; cell: (i: number) => string; strong?: boolean; edge?: boolean }

/** The chart as a table: the full equivalent for anyone not reading the lines. */
function PaceTable({ d, columns, rows, caption }: { d: Dashboard; columns: Column[]; rows: number[]; caption: string }) {
  return (
    <div className={`scroll-area mt-2 ${CHART_HEIGHT}`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-page text-left text-xs text-foreground-secondary">
          <tr className="border-b border-border-light">
            <th scope="col" className="py-2 pr-2 font-medium">
              {STEP_NAMES[d.series.granularity]}
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`py-2 text-right font-medium ${c.edge ? '' : 'pr-2'}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-light">
          {rows.map((i) => (
            <tr key={d.series.buckets[i]!.key}>
              <th scope="row" className="py-2 pr-2 text-left font-normal text-foreground">
                {bucketLabel(d.series.buckets[i]!, d.series.granularity)}
              </th>
              {columns.map((c) => (
                <td key={c.key} className={`num py-2 text-right ${c.edge ? '' : 'pr-2'} ${c.strong ? 'text-ink' : 'text-foreground-secondary'}`}>
                  {c.cell(i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A column heading with the line's key, so the table reads like the chart. */
const keyed = (slot: Slot | undefined, text: string) => (
  <span className="inline-flex items-center gap-1.5">
    <LineKey slot={slot} />
    {text}
  </span>
)

/**
 * How the money added up over the period, or where a balance stood. The
 * heading is the control ("How [all spending ▾] added up"): all spending
 * against the period before by default, or up to three lines the customer
 * picks (food, a category, money in, debt paid…), or a debt or savings
 * balance on its own. No card: the lines sit on the page.
 */
export function Pace({ dashboard: d, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const { ids, slots, choose } = useChartLines(d)
  const names = LINE_NAMES[d.period]
  const chosen = ids.flatMap((id) => d.series.lines[id] ?? [])
  const kind = kindOf(ids[0] ?? 'spent')
  const single = chosen.length === 1 ? chosen[0] : undefined
  const previous = kind === 'total' && single?.previous?.some((v) => v !== null) ? single.previous : null
  const tracking = chosen.some((line) => line.values.some((v) => v !== null))
  const since = chosen.flatMap((line) => line.since ?? []).sort()[0]
  const allSpending = ids.length === 1 && ids[0] === 'spent'

  const label =
    kind === 'balance'
      ? `${listLabels(ids)}, ${d.window.label}`
      : `${allSpending ? 'Spending' : listLabels(ids)} so far, ${d.window.label}${previous ? `, with ${names.previous.toLowerCase()} for comparison` : ''}`

  const plotLines: PlotLine[] = chosen.map((line) => {
    const meta = lineMeta(line.id)
    return {
      id: line.id,
      // A lone running total is "This month" beside "Last month"; the heading already says what it is.
      name: single && kind === 'total' ? names.current : meta.label,
      slot: slots[line.id] ?? 0,
      start: line.start,
      values: line.values,
      steps: line.steps,
      counts: line.counts,
      noun: meta.noun ?? null,
      joins: line.joins,
    }
  })

  const move = single && kind === 'balance' ? balanceMove(single, d) : null
  const legend: LegendItem[] = !tracking
    ? []
    : single
      ? kind === 'total'
        ? previous
          ? [
              { key: 'current', text: names.current, slot: slots[single.id] },
              { key: 'previous', text: names.previous, previous: true },
            ]
          : []
        : [{ key: single.id, text: move ? `${lineMeta(single.id).label} · ${move}` : lineMeta(single.id).label, slot: slots[single.id] }]
      : chosen.map((line) => ({ key: line.id, text: lineMeta(line.id).short, slot: slots[line.id] }))
  // Phones get the legend when there's more than one line to tell apart, or a balance's change to tell.
  const phoneLegend = legend.length > 1 || Boolean(move)

  const rows = d.series.buckets.map((_, i) => i).filter((i) => chosen.some((line) => line.values[i] !== null))
  const whole = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: Column[] =
    single && kind === 'total'
      ? [
          {
            key: 'step',
            header: STEP_HEADINGS[single.id] ?? 'Spent',
            cell: (i) => formatMoney(single.steps?.[i] ?? 0),
          },
          { key: 'so-far', header: 'So far', cell: (i) => whole(single.values[i]), strong: true },
          ...(previous ? [{ key: 'previous', header: names.previous, cell: (i: number) => whole(previous[i]), edge: true }] : []),
        ]
      : single
        ? [
            { key: single.id, header: keyed(slots[single.id], lineMeta(single.id).label), cell: (i) => whole(single.values[i]), strong: true },
            {
              key: 'change',
              header: 'Change',
              edge: true,
              cell: (i) => {
                const now = single.values[i]
                const before = i === 0 ? single.start : single.values[i - 1]
                if (now === null || now === undefined || before === null || before === undefined) return '–'
                const change = now - before
                // Signed the bank way, and never "−R 0" for a change that rounds to nothing.
                return formatSignedMoneyWhole(change)
              },
            },
          ]
        : chosen.map((line, k) => ({
            key: line.id,
            header: keyed(slots[line.id], lineMeta(line.id).short),
            cell: (i: number) => whole(line.values[i]),
            strong: k === 0,
            edge: k === chosen.length - 1,
          }))

  return (
    <section aria-labelledby="pace-title" className={`min-w-0 flex-col ${className}`}>
      {/* One line at every size: on large screens the chart's height is fixed, so a wrapped heading would push the page. */}
      <div className="flex min-h-8 shrink-0 items-center justify-between gap-x-4">
        <h2 id="pace-title" className="pane-title flex min-w-0 items-baseline gap-1 overflow-visible">
          {/* Real spaces between the words, so the heading's name reads as a sentence. */}
          <span className="shrink-0">{kind === 'total' ? 'How' : 'Where'}</span>{' '}
          <LinePicker dashboard={d} value={ids} slots={slots} onChange={choose} />{' '}
          <span className="shrink-0">{kind === 'total' ? 'added up' : 'stood'}</span>
        </h2>
        <div className="flex min-w-0 shrink-[3] items-center justify-end gap-3">
          {!asTable && legend.length > 0 && <PaceLegend items={legend} className="hidden sm:flex" />}
          <button
            type="button"
            className="btn btn-ghost min-h-8 shrink-0 px-2 text-xs whitespace-nowrap"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
          >
            <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
            {asTable ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>

      {!tracking ? (
        // A goal set up after this period: say so, rather than drawing an empty frame.
        <div className={`mt-2 flex w-full items-center justify-center px-6 ${CHART_HEIGHT}`}>
          <p className="max-w-xs text-center text-sm leading-relaxed text-foreground-secondary">
            You started tracking this{since ? ` on ${formatDay(since)}` : ''}, after this period.
          </p>
        </div>
      ) : asTable ? (
        <PaceTable d={d} columns={columns} rows={rows} caption={allSpending ? `Spending so far, ${d.window.label}` : label} />
      ) : (
        <>
          <div className={`mt-2 w-full ${CHART_HEIGHT}`}>
            <PaceLine
              buckets={d.series.buckets}
              granularity={d.series.granularity}
              kind={kind}
              lines={plotLines}
              comparison={previous ? { name: names.previous, values: previous } : null}
              label={label}
            />
          </div>
          {phoneLegend && <PaceLegend items={legend} className="mt-2 flex overflow-hidden whitespace-nowrap sm:hidden" />}
        </>
      )}
    </section>
  )
}

/* -------------------------------------------------------------- insights */

const TONE: Record<InsightTone, { icon: IconName; label: string; className: string }> = {
  warning: { icon: 'alert', label: 'Heads up', className: 'text-warning-text' },
  positive: { icon: 'check', label: 'Good news', className: 'text-success-text' },
  neutral: { icon: 'sparkle', label: 'Insight', className: 'text-accent-text' },
}

type Note = Insight & { followUp?: string }

function InsightItem({ insight, period, fromRead }: { insight: Note; period: Period | undefined; fromRead: boolean }) {
  const tone = TONE[insight.tone]
  const { enabled: canAsk, ask, preload } = useAskOrora()
  return (
    <div className="flex gap-3">
      <Icon name={tone.icon} className={`mt-0.5 size-4 shrink-0 ${tone.className}`} title={tone.label} />
      <div className="min-w-0">
        <p className="text-[0.9375rem] leading-snug font-medium text-ink">{insight.title}</p>
        <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">
          {insight.body}{' '}
          {insight.category && (
            <Link
              to="/dashboard/transactions"
              search={{ period, category: insight.category }}
              className="inline-action font-medium whitespace-nowrap text-accent-text hover:underline"
            >
              See purchases<span className="sr-only"> in {CATEGORY_LABELS[insight.category]}</span>
            </Link>
          )}
          {insight.category && canAsk && (
            <span aria-hidden="true" className="text-foreground-muted">
              {' · '}
            </span>
          )}
          {canAsk && (
            <button
              type="button"
              onClick={() => ask(insight.followUp ?? `Tell me more about this: ${insight.title}`, fromRead ? 'read' : 'insight')}
              onPointerEnter={preload}
              onFocus={preload}
              className="inline-action font-medium whitespace-nowrap text-accent-text hover:underline"
            >
              Ask about this<span className="sr-only">: {insight.title}</span>
            </button>
          )}
        </p>
      </div>
    </div>
  )
}

/**
 * Beside "Worth knowing": who wrote the notes, how ORORA's read is getting on,
 * or, before the customer has answered, the quiet way in to it.
 */
function ReadStatus({
  view,
  onRetry,
  count,
  offerOpen,
  onOffer,
}: {
  view: ReadView
  onRetry: () => void
  count: number
  offerOpen: boolean
  onOffer: () => void
}) {
  if (view.mode === 'offer') {
    return (
      <button
        type="button"
        onClick={onOffer}
        aria-expanded={offerOpen}
        className="inline-action flex items-center gap-1 rounded-full text-xs font-medium text-accent-text hover:underline"
      >
        <Icon name="sparkle" className="size-3.5" />
        Get ORORA’s read
      </button>
    )
  }
  if (view.mode === 'ready') {
    return (
      <span className="flex items-center gap-1 text-xs text-foreground-muted" title="Written by Claude, from Anthropic, from this period’s summary">
        <Icon name="sparkle" className="size-3.5 text-accent-text" />
        ORORA’s read
      </span>
    )
  }
  if (view.mode === 'loading') {
    return (
      <span role="status" className="flex items-center gap-1 text-xs text-foreground-muted">
        <Icon name="sparkle" className="size-3.5 animate-pulse text-accent-text" />
        Reading this period…
      </span>
    )
  }
  if (view.mode === 'error') {
    return (
      <button type="button" onClick={onRetry} className="inline-action flex items-center gap-1 text-xs text-foreground-muted hover:text-ink" title={view.message}>
        <Icon name="refresh" className="size-3.5" />
        ORORA’s read didn’t arrive · <span className="font-medium text-accent-text">Try again</span>
      </button>
    )
  }
  return count > 1 ? <span className="num text-xs text-foreground-muted">{count} notes</span> : null
}

/** The offer of ORORA's read, above the notes it would replace. Nothing is sent before a yes. */
function ReadOffer({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <div className="mt-1.5 mb-1 animate-settle rounded-control border border-dashed border-border px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name="sparkle" className="size-4 text-accent-text" />
        Want ORORA’s read of this?
      </p>
      <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
        Claude, from Anthropic, sums up what matters in the period you’re looking at and suggests what to do next. It’s sent this
        period’s totals, categories, top merchants, budgets and goals; ORORA keeps no copy. You can turn it off in Profile.
      </p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => onAnswer(true)} className="btn btn-primary min-h-8 px-3 text-xs">
          Turn on
        </button>
        <button type="button" onClick={() => onAnswer(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
          Not now
        </button>
      </div>
    </div>
  )
}

/**
 * The notes worth knowing on a frosted panel beside the chart: ORORA's read
 * (a written headline and notes from Claude) once the customer has turned it
 * on and it has arrived, the app's own notes until then. On large screens the
 * panel takes the chart's height (it adds none of its own) and scrolls inside.
 * Phones (`compact`) show it at its own height, the first `limit` notes, and
 * "Show all N notes" to open the rest in place.
 */
export function Insights({
  dashboard: d,
  period,
  className = '',
  compact = false,
  limit,
}: PaneProps & { compact?: boolean; limit?: number }) {
  const { view, retry, answer } = useAiRead(d)
  const [offerOpen, setOfferOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const firstMoreRef = useRef<HTMLLIElement>(null)
  const read = view.mode === 'ready' ? view.read : null
  // A period with nothing in it has nothing to note either ("Spending is down 100%" just says it's empty).
  const quiet = d.transactions.length === 0
  const notes: Note[] = read ? read.notes : quiet ? [] : d.insights
  const shown = visibleNotes(notes, limit, expanded)

  // A new read starts at its headline, wherever the reader had scrolled the notes to.
  useEffect(() => {
    if (read) listRef.current?.scrollTo({ top: 0 })
  }, [read])

  return (
    <section
      aria-labelledby="insights-title"
      className={`glass min-w-0 flex-col px-5 pb-1 ${compact && view.mode === 'hidden' ? 'pt-3' : 'pt-2.5'} ${className}`}
    >
      {/* Phones: the story's tab says "Worth knowing", and "Show all N notes" says how many. */}
      <PaneHeading
        id="insights-title"
        hideTitle={compact}
        action={
          compact && view.mode === 'hidden' ? null : (
            <ReadStatus
              view={view}
              onRetry={retry}
              count={notes.length}
              offerOpen={offerOpen}
              onOffer={() => {
                setOfferOpen((open) => !open)
                listRef.current?.scrollTo({ top: 0 })
              }}
            />
          )
        }
      >
        Worth knowing
      </PaneHeading>
      <div
        ref={listRef}
        className={
          compact
            ? 'mt-1 pb-3'
            : 'scroll-area -mr-3 mt-1 min-h-0 flex-1 pr-3 pb-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.75rem),transparent)]'
        }
      >
        {view.mode === 'offer' && offerOpen && <ReadOffer onAnswer={answer} />}
        {/* Keyed by the read, so each new one settles in rather than swapping words under the reader. */}
        <div key={read ? read.headline : 'notes'} className={read ? 'animate-settle' : undefined}>
          {read && <p className="pt-1.5 pb-3 font-display text-[1.0625rem] leading-snug text-ink lg:short:pb-2 lg:short:text-[0.9375rem]">{read.headline}</p>}
          {notes.length === 0 ? (
            <p className="pt-1 pb-3 text-[0.9375rem] text-foreground-secondary">
              {/* A quiet period isn't a steady one: there's simply nothing in it to read. */}
              {quiet ? 'Nothing to read for this period yet.' : 'Nothing unusual. Your spending looks steady.'}
            </p>
          ) : (
            <>
              <ul className={`divide-y divide-border-light ${read ? 'border-t border-border-light' : ''}`}>
                {shown.map((insight, index) => (
                  <li
                    key={insight.id}
                    // The first note "Show all" opened takes focus, so the reader carries on from there.
                    ref={index === limit ? firstMoreRef : undefined}
                    tabIndex={index === limit ? -1 : undefined}
                    className={`py-3 outline-offset-2 ${read ? '' : 'first:pt-1.5'}`}
                  >
                    <InsightItem insight={insight} period={period} fromRead={Boolean(read)} />
                  </li>
                ))}
              </ul>
              {shown.length < notes.length && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(true)
                    requestAnimationFrame(() => firstMoreRef.current?.focus())
                  }}
                  className="inline-action mt-1 mb-1 text-sm font-medium text-accent-text hover:underline"
                >
                  Show all {notes.length} notes
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

/** The notes on show: the first `limit` until the reader asks for them all. */
export function visibleNotes<T>(notes: T[], limit: number | undefined, expanded: boolean): T[] {
  return limit === undefined || expanded ? notes : notes.slice(0, Math.max(0, limit))
}

/* --------------------------------------------------------- where it went */

type BreakdownTab = 'categories' | 'merchants' | 'recurring'
type Part = { key: string; name: string; amount: number; detail: string; category?: SpendingCategory; rest?: boolean }

/** Screens tall enough for the longer lists (more parts named, more goals). */
const ROOMY = '(min-height: 960px)'

/** The biggest few parts are named (more when there's room); the rest fold into one grey part. */
function foldParts(
  parts: Omit<Part, 'detail'>[],
  total: number,
  named: number,
  detail?: (p: Omit<Part, 'detail'>) => string,
): Part[] {
  const share = (amount: number) => (total > 0 ? formatPercent(amount / total) : '')
  const describe = detail ?? ((p) => share(p.amount))
  const top = parts.slice(0, named).map((p) => ({ ...p, detail: describe(p) }))
  const rest = parts.slice(named)
  const restAmount = rest.reduce((sum, p) => sum + p.amount, 0)
  if (restAmount <= 0) return top
  return [...top, { key: 'rest', name: `${rest.length} more`, amount: restAmount, detail: share(restAmount), rest: true }]
}

/**
 * The whole as one bar split into its parts, biggest first, each a deeper tint
 * the bigger it is (one hue, so it stays calm), over a ranked list of the
 * parts in two columns (down the first, then the second) with their amounts
 * and shares. Pointing at a part picks out its row, and the other way round.
 */
function SplitBar({ parts, label, period, wideDetail }: { parts: Part[]; label: string; period: Period | undefined; wideDetail?: boolean }) {
  const [active, setActive] = useState<string | null>(null)
  const max = Math.max(1, ...parts.filter((p) => !p.rest).map((p) => p.amount))
  const color = (p: Part) =>
    p.rest
      ? 'var(--color-chart-context)'
      : `color-mix(in oklab, var(--color-chart-line) ${Math.round(38 + 62 * (p.amount / max))}%, var(--color-page))`
  const dim = (p: Part) => active !== null && active !== p.key

  return (
    // A container, so the list can drop the share column when its own columns get narrow.
    <div className="@container" onPointerLeave={() => setActive(null)}>
      <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.detail}`).join(', ')}`} className="flex h-3 w-full gap-0.5">
        {parts.map((p) => (
          <span
            key={p.key}
            className={`h-full min-w-[3px] rounded-full transition-opacity duration-150 ${dim(p) ? 'opacity-35' : ''}`}
            style={{ flex: `${p.amount} 1 0%`, background: color(p) }}
            onPointerEnter={() => setActive(p.key)}
          />
        ))}
      </div>

      <ul
        className="mt-4 flex flex-col sm:grid sm:grid-flow-col sm:grid-cols-2 sm:gap-x-8 lg:short:mt-3"
        style={{ gridTemplateRows: `repeat(${Math.ceil(parts.length / 2)}, auto)` }}
      >
        {parts.map((p) => {
          const body = (
            <>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color(p) }} />
              <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-foreground @max-[26rem]:text-sm">{p.name}</span>
              <span className="num shrink-0 text-sm text-ink">{formatMoneyWhole(p.amount)}</span>
              {/* Narrow columns keep the names whole; the share is still in the bar and the row's tooltip. */}
              <span
                className={`hidden shrink-0 text-right text-xs text-foreground-muted max-sm:block @min-[31rem]:block ${wideDetail ? 'w-16' : 'num w-9'}`}
              >
                {p.detail}
              </span>
            </>
          )
          // tap-row: a full 44px tall target on touch screens.
          const itemClass = `tap-row -mx-2 flex h-9 min-w-0 items-center gap-2.5 rounded-control px-2 transition-opacity duration-150 lg:short:h-8 @max-[26rem]:gap-2 ${dim(p) ? 'opacity-50' : ''}`
          const handlers = {
            onPointerEnter: () => setActive(p.key),
            onFocus: () => setActive(p.key),
            onBlur: () => setActive(null),
          }
          return (
            <li key={p.key} className="min-w-0">
              {p.category ? (
                <Link
                  to="/dashboard/transactions"
                  search={{ period, category: p.category }}
                  className={`${itemClass} hover:bg-glass`}
                  title={`${p.name} · ${formatMoneyWhole(p.amount)} · ${p.detail}. See the purchases.`}
                  {...handlers}
                >
                  {body}
                </Link>
              ) : (
                <div className={itemClass} title={`${p.name} · ${formatMoneyWhole(p.amount)} · ${p.detail}`} {...handlers}>
                  {body}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Where the money went, as one split bar: by category, merchant or recurring
 * payment. Phones (`compact`) leave the title to the story's tab.
 */
export function WhereItWent({ dashboard: d, period, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const named = useMediaQuery(ROOMY) ? 7 : 5
  const merchantsTotal = d.merchants.reduce((sum, m) => sum + m.spent, 0)
  const recurringTotal = d.recurring.payments.reduce((sum, p) => sum + p.amount, 0)

  const parts: Record<BreakdownTab, Part[]> = {
    categories: foldParts(
      d.categories.map((c) => ({ key: c.category, name: CATEGORY_LABELS[c.category], amount: c.spent, category: c.category })),
      d.totals.spent.current,
      named,
    ),
    merchants: foldParts(
      d.merchants.map((m) => ({ key: m.merchant, name: m.merchant, amount: m.spent })),
      merchantsTotal,
      named,
    ),
    recurring: foldParts(
      d.recurring.payments.map((p) => ({ key: p.merchant, name: p.merchant, amount: p.amount })),
      recurringTotal,
      named,
      (p) => {
        const payment = d.recurring.payments.find((x) => x.merchant === p.key)
        return payment ? `next ${formatWeekday(payment.nextDate)}` : ''
      },
    ),
  }
  const empty = {
    categories: 'No spending in this period yet.',
    merchants: 'No purchases in this period.',
    recurring: 'No regular debit orders or subscriptions found yet.',
  }[tab]
  const label = {
    categories: 'Spending by category',
    merchants: 'Day-to-day spending by merchant',
    recurring: `Recurring payments, ${formatMoneyWhole(d.recurring.monthlyTotal)} a month`,
  }[tab]

  return (
    <section aria-labelledby="where-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="where-title"
        hideTitle={compact}
        action={
          <TabList
            variant="pill"
            idPrefix="breakdown"
            label="Breakdown"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'categories', label: 'Categories' },
              { id: 'merchants', label: 'Merchants' },
              { id: 'recurring', label: 'Recurring' },
            ]}
          />
        }
      >
        Where it went
      </PaneHeading>

      <div {...tabPanel('breakdown', tab)} className="mt-3 lg:short:mt-2">
        {parts[tab].length === 0 ? (
          tab === 'categories' ? (
            <EmptyState illustration="receipt" title="No spending yet" />
          ) : (
            <p className="py-2 text-sm text-foreground-secondary">{empty}</p>
          )
        ) : (
          <SplitBar parts={parts[tab]} label={label} period={period} wideDetail={tab === 'recurring'} />
        )}
      </div>
    </section>
  )
}

/* ----------------------------------------------------------------- goals */

/**
 * The goals still in progress, one calm line each: the name, and how it's
 * going in a word or two ("Early", "Late at this pace", "Around Mar 2027"),
 * the same words as on Budgets & goals. Each line opens that goal there.
 */
export function Goals({ dashboard: d, className = '' }: PaneProps) {
  // One running late comes first, as on Budgets & goals, so it's never the one left off.
  const late = (g: (typeof d.goals)[number]) => (goalWords(g, d.asOf).tone === 'warn' ? 0 : 1)
  const open = d.goals.filter((g) => g.remaining > 0).sort((a, b) => late(a) - late(b))
  const shown = open.slice(0, useMediaQuery(ROOMY) ? 4 : 3)

  return (
    <section aria-labelledby="goals-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="goals-title"
        action={
          <Link to="/dashboard/budgets" search={{ view: 'goals' }} className={cardLink}>
            {open.length > shown.length ? `All ${open.length}` : open.length ? 'Open' : 'Start one'} <Icon name="arrow-right" className="size-4" />
          </Link>
        }
      >
        Goals
      </PaneHeading>

      {shown.length === 0 ? (
        <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">Save up for something, or pay a debt down, and watch it move here.</p>
      ) : (
        <ul className="mt-1 flex flex-col">
          {shown.map((row) => {
            const words = goalWords(row, d.asOf)
            return (
              <li key={row.goal.id}>
                <Link
                  to="/dashboard/budgets"
                  search={{ view: 'goals', id: row.goal.id }}
                  className="tap-row -mx-2 flex min-h-10 items-center justify-between gap-3 rounded-control px-2 transition-colors hover:bg-glass"
                >
                  <span className="min-w-0 truncate text-[0.9375rem] text-foreground">{row.goal.name}</span>
                  <span className={`num shrink-0 text-sm ${TONE_TEXT[words.tone]}`}>{words.word}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* -------------------------------------------------------------- add tile */

/**
 * A tile to add a transaction from the overview: the whole top opens the same
 * form as Add in the masthead, and four quick buttons (the add flow's own
 * kinds) open it already set to money spent, received, saved or put towards
 * debt, at its amount question.
 */
export function AddTile({ className = '' }: { className?: string }) {
  const { openQuickAdd } = useQuickAdd()
  const { shortcuts } = usePreferences()
  return (
    <section aria-label="Add a transaction" className={`glass min-w-0 flex-col justify-between gap-4 p-4 lg:short:gap-3 lg:short:p-3.5 ${className}`}>
      <button
        type="button"
        onClick={() => openQuickAdd()}
        aria-keyshortcuts={shortcuts ? 'N' : undefined}
        className="group -m-1 flex items-center gap-3 rounded-control p-1 text-left"
      >
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-bg text-accent-text transition-[transform,background-color] duration-200 group-hover:scale-105 group-hover:bg-accent-bg-strong">
          <Icon name="plus" className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-[0.9375rem] font-medium text-ink group-hover:underline">Add a transaction</span>
          <span className="mt-0.5 block truncate text-sm text-foreground-muted">
            Cash, a card or a transfer
            {shortcuts && (
              <>
                {' · '}
                <kbd className="key">N</kbd>
              </>
            )}
          </span>
        </span>
      </button>
      <div className="grid grid-cols-2 gap-2">
        {QUICK_ADD_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => openQuickAdd({ kind: k.id })}
            className="btn btn-secondary min-h-9 justify-start gap-2 px-3 text-sm lg:short:min-h-8"
          >
            <Icon name={k.icon} className="size-4 text-foreground-muted" />
            {k.label}
          </button>
        ))}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ start here */

/**
 * The overview before there's anything in it: one calm story instead of a
 * page of zeros. Adding by hand comes first (it needs no bank), then a
 * statement, and quietly, a bank. No period picker and no figures: there's
 * nothing yet to measure. Sized to fit a phone screen without scrolling.
 */
export function StartHere({ dashboard: d }: { dashboard: Dashboard }) {
  const { openQuickAdd } = useQuickAdd()
  const [uploading, setUploading] = useState(false)
  return (
    <section aria-labelledby="start-here-title" className="mx-auto my-auto flex w-full max-w-lg flex-col items-center px-5 py-6 text-center phone-short:py-2">
      <Illustration name="receipt" className="w-28 phone-short:w-20 lg:w-32" />
      <h2 id="start-here-title" className="mt-3 font-display text-[1.75rem] leading-tight font-normal text-ink">
        Your money story starts here
      </h2>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-foreground-secondary">
        Add what you spend, or bring in a statement. Notes and charts appear as soon as there’s something to read.
      </p>
      <div className="mt-6 flex w-full flex-col gap-2 phone-short:mt-5 sm:w-auto sm:flex-row">
        <button type="button" onClick={() => openQuickAdd()} className="btn btn-primary px-5 py-3 whitespace-nowrap">
          <Icon name="plus" className="size-4" />
          Add a transaction
        </button>
        <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-5 py-3 whitespace-nowrap">
          <Icon name="upload" className="size-4" />
          Upload a statement
        </button>
      </div>
      {/* Straight to choosing a bank (?connect=1 opens the dialog on Accounts). */}
      <Link
        to="/dashboard/accounts"
        search={{ connect: 1 }}
        className="mt-4 inline-flex min-h-11 items-center text-sm text-accent-text hover:underline phone-short:mt-2"
      >
        Connect a bank
      </Link>
      <StatementDialog open={uploading} dashboard={d} onClose={() => setUploading(false)} />
    </section>
  )
}
