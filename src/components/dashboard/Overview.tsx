import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAskOrora } from '~/components/ai/AskOrora'
import { useAiRead, type ReadView } from '~/components/ai/useAiRead'
import PaceLine, { bucketLabel, LineKey } from '~/components/charts/PaceLine'
import { useQuickAdd, type QuickAddKind } from '~/components/dashboard/QuickAdd'
import { Icon, type IconName } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { formatWeekday } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatPercent } from '~/lib/money'
import { usePreferences } from '~/lib/preferences'
import { CATEGORY_LABELS, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard, Delta, GoalRow, Insight, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { cardLink, EmptyState } from './parts'

type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }

/**
 * Height of the chart and of its table view: wider than tall, the way a line
 * over time reads best, and a little taller on tall screens.
 */
const CHART_HEIGHT = 'h-48 lg:h-[clamp(8rem,calc(30.5vh-6.67rem),26rem)] lg:short:h-32'

/** What the two lines are called, by period. */
const LINE_NAMES: Record<Period, { current: string; previous: string }> = {
  'this-month': { current: 'This month', previous: 'Last month' },
  'last-month': { current: 'Last month', previous: 'Month before' },
  '3m': { current: 'These 3 months', previous: 'The 3 before' },
  '6m': { current: 'These 6 months', previous: 'The 6 before' },
  '12m': { current: 'These 12 months', previous: 'The 12 before' },
}

/** A quiet section label, with an optional control at the end of the line. */
function PaneHeading({ id, children, action }: { id?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="pane-title">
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
 * The period in one frosted band: what was spent and how that compares on the
 * left, the four figures behind it on the right. Stacks on phones.
 */
export function Glance({ dashboard: d, className = '' }: PaneProps) {
  const t = d.totals
  const spent = t.spent.current
  const recurring = Math.min(d.series.recurring, spent)
  const stats = [
    { label: 'Money in', value: formatMoneyWhole(t.income.current), note: changeNote(t.income) },
    { label: 'Per day', value: formatMoneyWhole(t.dailyAverage.current), note: changeNote(t.dailyAverage) },
    { label: 'Purchases', value: formatCount(t.purchases.current), note: changeNote(t.purchases) },
    { label: 'Recurring', value: formatMoneyWhole(recurring), note: spent > 0 ? `${formatPercent(recurring / spent)} of spending` : null },
  ]

  return (
    <section aria-labelledby="glance-title" className={`glass flex-col px-5 py-4 sm:px-7 sm:py-5 lg:py-4 lg:short:py-3 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h2 id="glance-title" className="pane-title">
          At a glance
        </h2>
        <p className="text-sm text-foreground-muted">{d.window.label}</p>
      </div>

      <div className="mt-3 grid gap-y-5 lg:grid-cols-[minmax(0,auto)_1px_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:short:mt-2 xl:gap-x-14">
        <div className="min-w-0">
          <p className="text-sm text-foreground-muted">Spent</p>
          <p className="mt-1 font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
            {formatMoneyWhole(spent)}
          </p>
          <ChangeSentence d={d} />
        </div>
        <span aria-hidden="true" className="hidden h-20 w-px bg-border-light lg:block" />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="text-sm text-foreground-muted">{s.label}</dt>
              <dd className="num mt-1 text-xl whitespace-nowrap text-ink">{s.value}</dd>
              {s.note && <dd className="mt-0.5 truncate text-xs text-foreground-muted">{s.note}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ the chart */

/** How the spending added up over the period, against the period before. No card: the line sits on the page. */
export function Pace({ dashboard: d, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const names = LINE_NAMES[d.period]
  const compare = d.series.buckets.some((b) => b.previous !== null)
  const unit = { day: 'Day', week: 'Week', month: 'Month' }[d.series.granularity]

  return (
    <section aria-labelledby="pace-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="pace-title"
        action={
          <>
            {compare && !asTable && (
              <ul className="hidden items-center gap-4 text-xs text-foreground-secondary sm:flex" aria-label="Lines">
                <li className="flex items-center gap-1.5">
                  <LineKey tone="current" />
                  {names.current}
                </li>
                <li className="flex items-center gap-1.5">
                  <LineKey tone="previous" />
                  {names.previous}
                </li>
              </ul>
            )}
            <button
              type="button"
              className="btn btn-ghost min-h-8 px-2 text-xs whitespace-nowrap"
              aria-pressed={asTable}
              onClick={() => setAsTable((v) => !v)}
            >
              <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
              {asTable ? 'Chart' : 'Table'}
            </button>
          </>
        }
      >
        How it added up
      </PaneHeading>

      {asTable ? (
        <div className={`scroll-area mt-2 ${CHART_HEIGHT}`}>
          <table className="w-full text-sm">
            <caption className="sr-only">Spending so far, {d.window.label}</caption>
            <thead className="sticky top-0 bg-page text-left text-xs text-foreground-secondary">
              <tr className="border-b border-border-light">
                <th scope="col" className="py-2 pr-2 font-medium">
                  {unit}
                </th>
                <th scope="col" className="py-2 pr-2 text-right font-medium">
                  Spent
                </th>
                <th scope="col" className="py-2 pr-2 text-right font-medium">
                  So far
                </th>
                {compare && (
                  <th scope="col" className="py-2 text-right font-medium">
                    {names.previous}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {d.series.buckets
                .filter((b) => b.total !== null)
                .map((b) => (
                  <tr key={b.key}>
                    <th scope="row" className="py-2 pr-2 text-left font-normal text-foreground">
                      {bucketLabel(b, d.series.granularity)}
                    </th>
                    <td className="num py-2 pr-2 text-right text-foreground-secondary">{formatMoney(b.spent)}</td>
                    <td className="num py-2 pr-2 text-right text-ink">{formatMoneyWhole(b.total ?? 0)}</td>
                    {compare && (
                      <td className="num py-2 text-right text-foreground-secondary">
                        {b.previous === null ? '–' : formatMoneyWhole(b.previous)}
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={`mt-2 w-full ${CHART_HEIGHT}`}>
          <PaceLine
            buckets={d.series.buckets}
            granularity={d.series.granularity}
            names={names}
            label={`Spending so far, ${d.window.label}${compare ? `, with ${names.previous.toLowerCase()} for comparison` : ''}`}
          />
        </div>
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
              className="font-medium whitespace-nowrap text-accent-text hover:underline"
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
              className="font-medium whitespace-nowrap text-accent-text hover:underline"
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
        className="flex items-center gap-1 rounded-full text-xs font-medium text-accent-text hover:underline"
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
      <button type="button" onClick={onRetry} className="flex items-center gap-1 text-xs text-foreground-muted hover:text-ink" title={view.message}>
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
 */
export function Insights({ dashboard: d, period, className = '' }: PaneProps) {
  const { view, retry, answer } = useAiRead(d)
  const [offerOpen, setOfferOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const read = view.mode === 'ready' ? view.read : null
  const notes: Note[] = read ? read.notes : d.insights

  // A new read starts at its headline, wherever the reader had scrolled the notes to.
  useEffect(() => {
    if (read) listRef.current?.scrollTo({ top: 0 })
  }, [read])

  return (
    <section aria-labelledby="insights-title" className={`glass min-w-0 flex-col px-5 pt-2.5 pb-1 ${className}`}>
      <PaneHeading
        id="insights-title"
        action={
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
        }
      >
        Worth knowing
      </PaneHeading>
      <div
        ref={listRef}
        className="scroll-area -mr-3 mt-1 min-h-0 flex-1 pr-3 pb-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.75rem),transparent)]"
      >
        {view.mode === 'offer' && offerOpen && <ReadOffer onAnswer={answer} />}
        {/* Keyed by the read, so each new one settles in rather than swapping words under the reader. */}
        <div key={read ? read.headline : 'notes'} className={read ? 'animate-settle' : undefined}>
          {read && <p className="pt-1.5 pb-3 font-display text-[1.0625rem] leading-snug text-ink lg:short:pb-2 lg:short:text-[0.9375rem]">{read.headline}</p>}
          {notes.length === 0 ? (
            <p className="pt-1 pb-3 text-[0.9375rem] text-foreground-secondary">Nothing unusual. Your spending looks steady.</p>
          ) : (
            <ul className={`divide-y divide-border-light ${read ? 'border-t border-border-light' : ''}`}>
              {notes.map((insight) => (
                <li key={insight.id} className={`py-3 ${read ? '' : 'first:pt-1.5'}`}>
                  <InsightItem insight={insight} period={period} fromRead={Boolean(read)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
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
          const itemClass = `-mx-2 flex h-9 min-w-0 items-center gap-2.5 rounded-control px-2 transition-opacity duration-150 lg:short:h-8 @max-[26rem]:gap-2 ${dim(p) ? 'opacity-50' : ''}`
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

/** Where the money went, as one split bar: by category, merchant or recurring payment. */
export function WhereItWent({ dashboard: d, period, className = '' }: PaneProps) {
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

const GOAL_STATUS: Record<GoalRow['status'], { label: string; className: string }> = {
  done: { label: 'Done', className: 'text-success-text' },
  'on-track': { label: 'On track', className: 'text-foreground-muted' },
  behind: { label: 'Behind', className: 'text-warning-text' },
  open: { label: 'No deadline', className: 'text-foreground-muted' },
}

/** The goals still in progress, each with how far along it is. The full list is a link away. */
export function Goals({ dashboard: d, className = '' }: PaneProps) {
  const open = d.goals.filter((g) => g.status !== 'done')
  const shown = open.slice(0, useMediaQuery(ROOMY) ? 3 : 2)

  return (
    <section aria-labelledby="goals-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="goals-title"
        action={
          <Link to="/dashboard/budgets" className={cardLink}>
            {open.length > shown.length ? `All ${open.length}` : open.length ? 'Open' : 'Start one'} <Icon name="arrow-right" className="size-4" />
          </Link>
        }
      >
        Goals
      </PaneHeading>

      {shown.length === 0 ? (
        <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">Save up for something, or pay a debt down, and watch it move here.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-4">
          {shown.map((row) => {
            const saving = row.goal.kind === 'save'
            const status = GOAL_STATUS[row.status]
            return (
              <li key={row.goal.id} className="min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-[0.9375rem] text-foreground">{row.goal.name}</p>
                  <p className="num shrink-0 text-sm text-ink">{formatPercent(row.progress)}</p>
                </div>
                <div
                  className="mt-1.5 h-1.5 rounded-full bg-chart-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(row.progress * 100)}
                  aria-label={`${row.goal.name} progress`}
                >
                  <div
                    className="h-full rounded-full bg-chart-bar"
                    style={{ width: `${Math.max(row.progress > 0 ? 2 : 0, row.progress * 100)}%` }}
                  />
                </div>
                <p className="mt-1 truncate text-xs text-foreground-muted">
                  <span className="num">
                    {saving
                      ? `${formatMoneyWhole(row.current)} of ${formatMoneyWhole(row.goal.target)}`
                      : `${formatMoneyWhole(row.current)} still owed`}
                  </span>
                  {' · '}
                  <span className={status.className}>{status.label}</span>
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* -------------------------------------------------------------- add tile */

/** The kinds the add form handles, so the tile can open it already set to one. */
const ADD_KINDS: { kind: QuickAddKind; label: string; icon: IconName }[] = [
  { kind: 'spent', label: 'Spent', icon: 'shopping' },
  { kind: 'received', label: 'Received', icon: 'income' },
  { kind: 'saved', label: 'Saved', icon: 'savings' },
  { kind: 'debt', label: 'Debt', icon: 'debt' },
]

/**
 * A tile to add a transaction from the overview: the whole top opens the same
 * form as Add in the masthead, and four quick buttons open it already set to
 * money spent, received, saved or put towards debt.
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
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-page transition-transform duration-200 group-hover:scale-105">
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
        {ADD_KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            onClick={() => openQuickAdd({ kind: k.kind })}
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
