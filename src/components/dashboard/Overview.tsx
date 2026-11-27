import { Link } from '@tanstack/react-router'
import { useId, useState, type ReactNode } from 'react'
import SpendColumns, { bucketLabel } from '~/components/charts/SpendColumns'
import { CategoryIcon, Icon, type IconName } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { formatWeekday } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatPercent } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard, Insight, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { cardLink, EmptyState } from './parts'

type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }

/** Horizontal padding shared by both overview columns, so their edges line up with the page title. */
const PAD = 'px-5 sm:px-7 lg:px-8 xl:px-10'

/** How many rows a list shows before "Show all". */
const FIRST_ROWS = 5

/** A quiet section label, with an optional action at the end of the line. */
function PaneHeading({ id, children, action }: { id?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-8 shrink-0 items-center justify-between gap-3">
      <h2 id={id} className="pane-title">
        {children}
      </h2>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** "13% more than the same days last month": the words carry the meaning, the colour only echoes it. */
function ChangeSentence({ d }: { d: Dashboard }) {
  const change = d.totals.spent.change
  if (change === null) return <p className="mt-2 text-base text-foreground-muted">Nothing earlier to compare with yet.</p>
  const against = d.period === 'this-month' ? 'the same days last month' : d.window.previousLabel
  if (Math.abs(change) < 0.005) return <p className="mt-2 text-base text-foreground-secondary">About the same as {against}.</p>
  const up = change > 0
  return (
    <p className="mt-2 text-base text-foreground-secondary">
      <span className={`font-medium ${up ? 'text-danger-text' : 'text-success-text'}`}>
        {formatPercent(Math.abs(change))} {up ? 'more' : 'less'}
      </span>{' '}
      than {against}
    </p>
  )
}

/**
 * Height of the chart (and of its table view). Fixed rather than stretched to
 * fill the column: a column chart reads best wider than tall, and the page
 * ends where the data does.
 */
const CHART_HEIGHT = 'h-44 sm:h-52 lg:h-56 lg:short:h-40'

/**
 * The summary column: one number with a sentence about it and three quiet
 * figures beside it, spending over time, and the plan in a line. Everything
 * else lives one tap away.
 */
export function SpendLead({ dashboard: d, period, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const total = d.totals.spent.current
  const recurring = Math.min(d.series.excludedRecurring, total)
  const stats = [
    { label: 'Money in', value: formatMoneyWhole(d.totals.income.current) },
    { label: 'Per day', value: formatMoneyWhole(d.totals.dailyAverage.current) },
    { label: 'Purchases', value: formatCount(d.totals.purchases.current) },
  ]
  const unit = { day: 'day', week: 'week', month: 'month' }[d.series.granularity]
  const chartTitle = `Day-to-day spending each ${unit}`

  return (
    <section aria-labelledby="lead-title" className={`scroll-area min-h-0 flex-col pb-6 lg:pb-8 lg:short:pb-5 ${PAD} ${className}`}>
      {/* The figure and its sentence, with the three quiet figures beside them when there's room (below when not). */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <PaneHeading id="lead-title">Spent, {d.window.label}</PaneHeading>
          <p className="num font-display text-[3rem] leading-none font-normal tracking-tight text-ink sm:text-[3.75rem] sm:short:text-[3.25rem]">
            {formatMoneyWhole(total)}
          </p>
          <ChangeSentence d={d} />
          {recurring > 0 && (
            <p className="mt-0.5 text-sm text-foreground-muted">Including {formatMoneyWhole(recurring)} in recurring payments.</p>
          )}
        </div>
        <dl className="flex gap-x-8">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="text-sm whitespace-nowrap text-foreground-muted">{s.label}</dt>
              <dd className="num mt-0.5 text-lg whitespace-nowrap text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-7 flex shrink-0 flex-col short:mt-5">
        <PaneHeading
          action={
            <button
              type="button"
              className="btn btn-ghost min-h-8 px-2 text-xs whitespace-nowrap"
              aria-pressed={asTable}
              onClick={() => setAsTable((v) => !v)}
            >
              <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
              {asTable ? 'Chart' : 'Table'}
            </button>
          }
        >
          Each {unit}
          {recurring > 0 && (
            <span className="text-foreground-muted">
              {' · '}
              <span className="sm:hidden">excl. recurring</span>
              <span className="hidden sm:inline">without recurring payments</span>
            </span>
          )}
        </PaneHeading>
        {asTable ? (
          <div className={`scroll-area mt-1 ${CHART_HEIGHT}`}>
            <table className="w-full text-sm">
              <caption className="sr-only">
                {chartTitle}, {d.window.label}
              </caption>
              <thead className="sticky top-0 bg-page text-left text-xs text-foreground-secondary">
                <tr className="border-b border-border-light">
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {unit.charAt(0).toUpperCase() + unit.slice(1)}
                  </th>
                  <th scope="col" className="py-2 pr-2 text-right font-medium">
                    Spent
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Purchases
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {d.series.buckets
                  .filter((b) => !b.future)
                  .map((b) => (
                    <tr key={b.key}>
                      <th scope="row" className="py-2 pr-2 text-left font-normal text-foreground">
                        {bucketLabel(b, d.series.granularity)}
                      </th>
                      <td className="num py-2 pr-2 text-right text-ink">{formatMoney(b.spent)}</td>
                      <td className="num py-2 text-right text-foreground-secondary">{b.count}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={`mt-2 w-full ${CHART_HEIGHT}`}>
            <SpendColumns
              buckets={d.series.buckets}
              average={d.series.average}
              granularity={d.series.granularity}
              label={`${chartTitle}, ${d.window.label}`}
            />
          </div>
        )}
      </div>

      <PlanLine dashboard={d} period={period} />
    </section>
  )
}

/**
 * The details column, in reading order: the one note that matters most (the
 * rest folded away), then where the money went.
 */
export function Glance({ dashboard: d, period, className = '' }: PaneProps) {
  return (
    <div className={`scroll-area min-h-0 flex-col gap-7 pb-6 lg:pb-8 short:gap-6 lg:short:pb-5 ${PAD} ${className}`}>
      <Notes dashboard={d} period={period} />
      <WhereItWent dashboard={d} period={period} />
    </div>
  )
}

const TONE: Record<InsightTone, { icon: IconName; label: string; className: string }> = {
  warning: { icon: 'alert', label: 'Heads up', className: 'text-warning-text' },
  positive: { icon: 'check', label: 'Good news', className: 'text-success-text' },
  neutral: { icon: 'sparkle', label: 'Insight', className: 'text-accent-text' },
}

function InsightItem({ insight, period }: { insight: Insight; period: Period | undefined }) {
  const tone = TONE[insight.tone]
  return (
    <div className="flex gap-3">
      <Icon name={tone.icon} className={`mt-0.5 size-4 shrink-0 ${tone.className}`} title={tone.label} />
      <div className="min-w-0">
        <p className="text-[0.9375rem] leading-snug font-medium text-ink">{insight.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-foreground-secondary">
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
        </p>
      </div>
    </div>
  )
}

/** The most important note on a frosted panel; the others wait behind "more notes" on the title line. */
function Notes({ dashboard: d, period }: PaneProps) {
  const [open, setOpen] = useState(false)
  const moreId = useId()
  const [first, ...rest] = d.insights

  return (
    <section aria-labelledby="notes-title" className="glass shrink-0 px-5 pt-2.5 pb-4">
      <PaneHeading
        id="notes-title"
        action={
          rest.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={moreId}
              onClick={() => setOpen((v) => !v)}
              className="-mr-1 inline-flex min-h-8 items-center gap-1 rounded-control px-1 text-sm font-medium text-accent-text hover:underline"
            >
              {open ? 'Show less' : `${rest.length} more ${rest.length === 1 ? 'note' : 'notes'}`}
              <Icon name="chevron-down" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )
        }
      >
        Worth knowing
      </PaneHeading>
      {!first ? (
        <p className="mt-1 text-[0.9375rem] text-foreground-secondary">Nothing unusual. Your spending looks steady.</p>
      ) : (
        <>
          <div className="mt-1.5">
            <InsightItem insight={first} period={period} />
          </div>
          {rest.length > 0 && (
            <ul id={moreId} hidden={!open} className="mt-3.5 flex flex-col gap-3.5 border-t border-border-light pt-3.5">
              {rest.map((insight) => (
                <li key={insight.id}>
                  <InsightItem insight={insight} period={period} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

type BreakdownTab = 'categories' | 'merchants' | 'recurring'

/** Where the money went: the top few by category, merchant or recurring payment, with the rest one tap away. */
function WhereItWent({ dashboard: d, period }: PaneProps) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const [all, setAll] = useState(false)
  const total = { categories: d.categories.length, merchants: d.merchants.length, recurring: d.recurring.payments.length }[tab]
  const shown = all ? Infinity : FIRST_ROWS
  const maxCategory = Math.max(...d.categories.map((c) => c.spent), 1)
  const maxMerchant = Math.max(...d.merchants.map((m) => m.spent), 1)

  return (
    <section aria-labelledby="where-title" className="flex shrink-0 flex-col">
      {/* The tabs share the title's line; on a narrow column they drop below it. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="where-title" className="pane-title">
          Where it went
        </h2>
        <TabList
          variant="pill"
          idPrefix="breakdown"
          label="Breakdown"
          className="shrink-0"
          value={tab}
          onChange={(next) => {
            setTab(next)
            setAll(false)
          }}
          tabs={[
            { id: 'categories', label: 'Categories' },
            { id: 'merchants', label: 'Merchants' },
            { id: 'recurring', label: 'Recurring' },
          ]}
        />
      </div>

      <div {...tabPanel('breakdown', tab)} className="mt-2">
        {tab === 'categories' &&
          (d.categories.length === 0 ? (
            <EmptyState illustration="receipt" title="No spending yet" />
          ) : (
            <ul className="-mx-2 flex flex-col">
              {d.categories.slice(0, shown).map((row) => (
                <li key={row.category}>
                  <Link
                    to="/dashboard/transactions"
                    search={{ period, category: row.category }}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-control px-2 py-1.5 hover:bg-glass"
                  >
                    <CategoryIcon category={row.category} className="row-span-2 size-7" />
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate text-[0.9375rem] text-foreground">{CATEGORY_LABELS[row.category]}</span>
                      <span className="num shrink-0 text-xs text-foreground-muted">{formatPercent(row.share)}</span>
                    </span>
                    <span className="num text-right text-[0.9375rem] text-ink">{formatMoneyWhole(row.spent)}</span>
                    <span className="col-span-2 mt-1 h-1 rounded-full bg-chart-track" aria-hidden="true">
                      <span
                        className="block h-full rounded-full bg-chart-bar"
                        style={{ width: `${Math.max(1.5, (row.spent / maxCategory) * 100)}%` }}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'merchants' &&
          (d.merchants.length === 0 ? (
            <p className="py-2 text-sm text-foreground-secondary">No purchases in this period.</p>
          ) : (
            <ol className="flex flex-col">
              {d.merchants.slice(0, shown).map((m) => (
                <li key={m.merchant} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1.5">
                  <span className="truncate text-[0.9375rem] text-foreground">
                    {m.merchant}{' '}
                    <span className="text-sm text-foreground-muted">
                      · {m.count} {m.count === 1 ? 'visit' : 'visits'}
                    </span>
                  </span>
                  <span className="num text-right text-[0.9375rem] text-ink">{formatMoneyWhole(m.spent)}</span>
                  <span className="col-span-2 mt-1 h-1 rounded-full bg-chart-track" aria-hidden="true">
                    <span className="block h-full rounded-full bg-chart-bar" style={{ width: `${Math.max(2, (m.spent / maxMerchant) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ol>
          ))}

        {tab === 'recurring' &&
          (d.recurring.payments.length === 0 ? (
            <p className="py-2 text-sm text-foreground-secondary">No regular debit orders or subscriptions found yet.</p>
          ) : (
            <>
              <p className="text-sm text-foreground-muted">
                {formatMoneyWhole(d.recurring.monthlyTotal)} a month across {d.recurring.payments.length}
              </p>
              <ul className="mt-1 flex flex-col">
                {d.recurring.payments.slice(0, shown).map((p) => (
                  <li key={p.merchant} className="flex items-center gap-3 py-1.5">
                    <CategoryIcon category={p.category} className="size-7" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.9375rem] leading-snug text-foreground">{p.merchant}</p>
                      <p className="text-sm leading-snug text-foreground-muted">
                        Next {formatWeekday(p.nextDate)}
                        {p.previousAmount !== null && <span className="text-warning-text"> · was {formatMoneyWhole(p.previousAmount)}</span>}
                      </p>
                    </div>
                    <p className="num text-[0.9375rem] text-ink">{formatMoney(p.amount)}</p>
                  </li>
                ))}
              </ul>
            </>
          ))}

        {total > FIRST_ROWS && (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
            className="mt-1 inline-flex min-h-8 items-center gap-1 text-sm font-medium text-accent-text hover:underline"
          >
            {all ? 'Show fewer' : `Show all ${total}`}
            <Icon name="chevron-down" className={`size-4 transition-transform ${all ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
    </section>
  )
}

/** Budgets and goals in a sentence under the chart, with the full plan a link away. */
function PlanLine({ dashboard: d }: PaneProps) {
  const active = d.budgets.rows.filter((r) => r.phase === 'active')
  const over = active.filter((r) => r.status === 'over').length
  const near = active.filter((r) => r.status === 'near').length
  const goal = d.goals.find((g) => g.status !== 'done')

  const parts: string[] = []
  if (active.length) {
    parts.push(
      over
        ? `${over} of ${active.length} ${active.length === 1 ? 'budget is' : 'budgets are'} over`
        : near
          ? `${near} ${near === 1 ? 'budget is' : 'budgets are'} close to the limit`
          : `${active.length === 1 ? 'Your budget is' : `All ${active.length} budgets are`} on track`,
    )
  }
  if (goal) parts.push(`${goal.goal.name} is ${formatPercent(goal.progress)} of the way there`)

  return (
    <section aria-labelledby="plan-title" className="mt-6 shrink-0 border-t border-border-light pt-3 short:mt-5">
      <PaneHeading
        id="plan-title"
        action={
          <Link to="/dashboard/budgets" className={cardLink}>
            {parts.length ? 'Open' : 'Start'} <Icon name="arrow-right" className="size-4" />
          </Link>
        }
      >
        Your plan
      </PaneHeading>
      <p className="text-[0.9375rem] leading-relaxed text-foreground-secondary">
        {parts.length ? `${parts.join('. ')}.` : 'Set a budget or a savings goal, and we’ll track it as you spend.'}
      </p>
    </section>
  )
}
