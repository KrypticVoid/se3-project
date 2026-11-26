import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { BudgetBar, BudgetStatusText } from '~/components/charts/BudgetMeter'
import Delta from '~/components/charts/Delta'
import SpendColumns, { bucketLabel } from '~/components/charts/SpendColumns'
import { CategoryIcon, Icon, type IconName } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { formatDay, formatWeekday } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatPercent, formatSignedMoney } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { useQuickAdd } from './QuickAdd'
import { cardLink, EmptyState } from './parts'

type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }

/** Horizontal padding shared by every overview column, so their edges line up with the page title on the band. */
const PAD = 'px-5 sm:px-7 lg:px-8 xl:px-10'

/** Section label with a hairline that runs to the section's action. */
function PaneHeading({ id, children, action }: { id?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-9 shrink-0 items-center gap-3">
      <h2 id={id} className="pane-title flex-1">
        {children}
      </h2>
      {action}
    </div>
  )
}

/** "13% more than the same days last month", with the arrow and colour saying the same thing as the words. */
function ChangeSentence({ d }: { d: Dashboard }) {
  const change = d.totals.spent.change
  if (change === null) return <p className="mt-2 text-base text-foreground-muted">Nothing earlier to compare with yet.</p>
  const against = d.period === 'this-month' ? 'the same days last month' : d.window.previousLabel
  if (Math.abs(change) < 0.005) return <p className="mt-2 text-base text-foreground-secondary">About the same as {against}.</p>
  const up = change > 0
  return (
    <p className="mt-2 text-base text-foreground-secondary">
      <span className={`inline-flex items-center gap-1 font-semibold ${up ? 'text-danger-text' : 'text-success-text'}`}>
        <Icon name={up ? 'trend-up' : 'trend-down'} className="size-4" />
        {formatPercent(Math.abs(change))} {up ? 'more' : 'less'}
      </span>{' '}
      than {against}
    </p>
  )
}

/** The lead column: what was spent, the period's other headline figures, and spending over time. */
export function SpendLead({ dashboard: d, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const total = d.totals.spent.current
  const recurring = Math.min(d.series.excludedRecurring, total)
  const parts = [
    { label: 'Day-to-day', value: total - recurring, swatch: 'bg-chart-bar' },
    { label: 'Recurring', value: recurring, swatch: 'bg-chart-muted' },
  ].filter((p) => p.value > 0)
  const stats = [
    { label: 'Money in', value: formatMoneyWhole(d.totals.income.current), change: d.totals.income.change, good: 'up' as const },
    { label: 'Per day', value: formatMoneyWhole(d.totals.dailyAverage.current), change: d.totals.dailyAverage.change, good: 'down' as const },
    { label: 'Purchases', value: formatCount(d.totals.purchases.current), change: d.totals.purchases.change, good: 'neutral' as const },
  ]
  const unit = { day: 'day', week: 'week', month: 'month' }[d.series.granularity]
  const chartTitle = `Day-to-day spending per ${unit}`

  return (
    <section aria-labelledby="lead-title" className={`scroll-area min-h-0 flex-col py-5 lg:py-7 lg:short:py-5 ${PAD} ${className}`}>
      <PaneHeading id="lead-title">Spent · {d.window.label}</PaneHeading>

      {/* The headline on the left, the period's other figures in a ruled column beside it. */}
      <div className="mt-3 grid shrink-0 gap-x-10 gap-y-5 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="font-display text-5xl leading-none font-bold tracking-tight text-ink sm:text-6xl sm:short:text-5xl">
            <span className="marker-swash num">{formatMoneyWhole(total)}</span>
          </p>
          <ChangeSentence d={d} />
          {parts.length > 1 && (
            <div className="mt-5 max-w-md">
              <div className="flex h-1.5 gap-0.5" aria-hidden="true">
                {parts.map((p) => (
                  <span key={p.label} className={`h-full rounded-full ${p.swatch}`} style={{ width: `${(p.value / total) * 100}%` }} />
                ))}
              </div>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {parts.map((p) => (
                  <div key={p.label} className="flex items-center gap-1.5">
                    <span className={`size-2 rounded-full ${p.swatch}`} aria-hidden="true" />
                    <dt className="text-foreground-secondary">{p.label}</dt>
                    <dd className="num font-semibold text-ink">
                      {formatMoneyWhole(p.value)} <span className="font-normal text-foreground-muted">{formatPercent(p.value / total)}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-3 divide-x divide-border-light border-y border-border-light py-3 sm:grid-cols-1 sm:content-start sm:divide-x-0 sm:divide-y sm:border-y-0 sm:border-l sm:py-0 sm:pl-6">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 px-3 first:pl-0 sm:px-0 sm:py-2.5 sm:first:pt-0 sm:last:pb-0">
              <dt className="truncate text-sm text-foreground-secondary">{s.label}</dt>
              <dd className="num mt-0.5 truncate font-display text-xl font-bold text-ink">{s.value}</dd>
              <dd>
                <Delta change={s.change} good={s.good} />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-6 flex min-h-0 flex-1 flex-col short:mt-4">
        <PaneHeading
          action={
            <button
              type="button"
              className="btn btn-ghost min-h-8 px-2 text-xs"
              aria-pressed={asTable}
              onClick={() => setAsTable((v) => !v)}
            >
              <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
              {asTable ? 'Chart' : 'Table'}
            </button>
          }
        >
          Day-to-day per {unit}
          {d.series.excludedRecurring > 0 && <span className="normal-case tracking-normal text-foreground-muted"> · without recurring</span>}
        </PaneHeading>
        {asTable ? (
          <div className="scroll-area mt-2 max-h-80 min-h-0 flex-1 lg:max-h-none">
            <table className="w-full text-sm">
              <caption className="sr-only">
                {chartTitle}, {d.window.label}
              </caption>
              <thead className="sticky top-0 bg-card text-left text-xs text-foreground-secondary">
                <tr className="border-b border-border-light">
                  <th scope="col" className="py-2 pr-2 font-semibold">
                    {unit.charAt(0).toUpperCase() + unit.slice(1)}
                  </th>
                  <th scope="col" className="py-2 pr-2 text-right font-semibold">
                    Spent
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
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
          <div className="mt-3 h-64 min-h-0 w-full lg:h-auto lg:flex-1">
            <SpendColumns
              buckets={d.series.buckets}
              average={d.series.average}
              granularity={d.series.granularity}
              label={`${chartTitle}, ${d.window.label}`}
            />
          </div>
        )}
      </div>
    </section>
  )
}

type BreakdownTab = 'categories' | 'merchants' | 'recurring' | 'latest'

/** Where the money went: by category, by merchant, what leaves every month, and the latest transactions. */
export function WhereItWent({ dashboard: d, period, className = '' }: PaneProps) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const maxCategory = Math.max(...d.categories.map((c) => c.spent), 1)
  const maxMerchant = Math.max(...d.merchants.map((m) => m.spent), 1)
  const note = {
    categories: `${d.categories.length} ${d.categories.length === 1 ? 'category' : 'categories'} · ${d.window.label}`,
    merchants: `Day-to-day purchases · ${d.window.label}`,
    recurring: d.recurring.payments.length
      ? `${formatMoneyWhole(d.recurring.monthlyTotal)} a month across ${d.recurring.payments.length}`
      : 'Debit orders and subscriptions',
    latest: 'Newest first, from every account',
  }[tab]

  return (
    <section aria-labelledby="where-title" className={`min-h-0 flex-col py-5 lg:py-7 lg:short:py-5 ${PAD} ${className}`}>
      <PaneHeading id="where-title">Where it went</PaneHeading>
      <TabList
        variant="pill"
        idPrefix="breakdown"
        label="Breakdown"
        className="mt-2 shrink-0 self-start"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'categories', label: 'Categories' },
          { id: 'merchants', label: 'Merchants' },
          { id: 'recurring', label: 'Recurring' },
          { id: 'latest', label: 'Latest' },
        ]}
      />
      <p className="mt-2 shrink-0 truncate text-sm text-foreground-muted">{note}</p>

      <div {...tabPanel('breakdown', tab)} className="scroll-area -mx-2 mt-2 min-h-0 flex-1 px-2">
        {tab === 'categories' &&
          (d.categories.length === 0 ? (
            <EmptyState illustration="receipt" title="No spending yet" />
          ) : (
            <ul className="-mx-2 flex flex-col">
              {d.categories.map((row) => (
                <li key={row.category}>
                  <Link
                    to="/dashboard/transactions"
                    search={{ period, category: row.category }}
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-control px-2 py-2.5 hover:bg-surface"
                  >
                    <CategoryIcon category={row.category} className="row-span-2 size-9" />
                    <span className="truncate text-[0.9375rem] font-semibold text-ink">{CATEGORY_LABELS[row.category]}</span>
                    <span className="num text-right text-[0.9375rem] font-semibold text-ink">{formatMoneyWhole(row.spent)}</span>
                    <span className="h-1.5 rounded-full bg-chart-track" aria-hidden="true">
                      <span
                        className="block h-full rounded-full bg-chart-bar"
                        style={{ width: `${Math.max(1.5, (row.spent / maxCategory) * 100)}%` }}
                      />
                    </span>
                    <span className="text-right text-xs text-foreground-muted">
                      {formatPercent(row.share)}
                      {row.change !== null && Math.abs(row.change) >= 0.005 && (
                        <span className={row.change > 0 ? 'text-danger-text' : 'text-success-text'}>
                          {' · '}
                          {row.change > 0 ? '↑' : '↓'}
                          <span className="sr-only">{row.change > 0 ? ' up ' : ' down '}</span>
                          {formatPercent(Math.abs(row.change))}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'merchants' &&
          (d.merchants.length === 0 ? (
            <p className="py-4 text-sm text-foreground-secondary">No purchases in this period.</p>
          ) : (
            <ol className="flex flex-col">
              {d.merchants.map((m, i) => (
                <li key={m.merchant} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-3 gap-y-1.5 py-2.5">
                  <span className="num row-span-2 font-display text-base font-bold text-foreground-muted">{i + 1}</span>
                  <span className="truncate text-[0.9375rem] font-semibold text-ink">
                    {m.merchant}{' '}
                    <span className="text-sm font-normal text-foreground-muted">
                      · {m.count} {m.count === 1 ? 'visit' : 'visits'}
                    </span>
                  </span>
                  <span className="num text-right text-[0.9375rem] font-semibold text-ink">{formatMoneyWhole(m.spent)}</span>
                  <span className="col-span-2 h-1.5 rounded-full bg-chart-track" aria-hidden="true">
                    <span className="block h-full rounded-full bg-chart-bar" style={{ width: `${Math.max(2, (m.spent / maxMerchant) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ol>
          ))}

        {tab === 'recurring' &&
          (d.recurring.payments.length === 0 ? (
            <p className="py-4 text-sm text-foreground-secondary">No regular debit orders or subscriptions found yet.</p>
          ) : (
            <ul className="divide-y divide-border-light">
              {d.recurring.payments.map((p) => (
                <li key={p.merchant} className="flex items-center gap-3 py-3">
                  <CategoryIcon category={p.category} className="size-9" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.9375rem] font-semibold text-ink">{p.merchant}</p>
                    <p className="text-sm text-foreground-muted">
                      Next {formatWeekday(p.nextDate)}
                      {p.previousAmount !== null && <span className="text-warning-text"> · was {formatMoneyWhole(p.previousAmount)}</span>}
                    </p>
                  </div>
                  <p className="num text-[0.9375rem] font-semibold text-ink">{formatMoney(p.amount)}</p>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'latest' &&
          (d.recent.length === 0 ? (
            <EmptyState illustration="receipt" title="Nothing here yet" />
          ) : (
            <>
              <ul className="divide-y divide-border-light">
                {d.recent.slice(0, 25).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-3">
                    <CategoryIcon category={t.category} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.9375rem] font-semibold text-ink">{t.merchant}</p>
                      <p className="truncate text-sm text-foreground-muted">
                        {formatDay(t.date)} · {CATEGORY_LABELS[t.category]}
                        {t.source === 'manual' && <span className="text-accent-text"> · added by you</span>}
                      </p>
                    </div>
                    <p
                      className={`num text-[0.9375rem] font-semibold whitespace-nowrap ${t.amount > 0 ? 'text-success-text' : 'text-ink'}`}
                    >
                      {formatSignedMoney(t.amount)}
                    </p>
                  </li>
                ))}
              </ul>
              <Link to="/dashboard/transactions" search={{ period }} className={`${cardLink} my-3`}>
                All transactions <Icon name="arrow-right" className="size-4" />
              </Link>
            </>
          ))}
      </div>
    </section>
  )
}

const TONE: Record<InsightTone, { icon: IconName; label: string; className: string }> = {
  warning: { icon: 'alert', label: 'Heads up', className: 'bg-warning-soft text-warning-text' },
  positive: { icon: 'check', label: 'Good news', className: 'bg-success-soft text-success-text' },
  neutral: { icon: 'sparkle', label: 'Insight', className: 'bg-accent-bg text-accent-text' },
}

/** The notes column: what stands out this period, then budgets and goals at a glance. */
export function NotesColumn({ dashboard: d, period, className = '' }: PaneProps) {
  return (
    <div className={`scroll-area min-h-0 flex-col py-5 lg:py-7 lg:short:py-5 ${PAD} ${className}`}>
      <section aria-labelledby="notes-title">
        <PaneHeading id="notes-title">Worth knowing</PaneHeading>
        {d.insights.length === 0 ? (
          <p className="mt-3 text-[0.9375rem] text-foreground-secondary">Nothing unusual. Your spending looks steady.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border-light">
            {d.insights.map((insight) => {
              const tone = TONE[insight.tone]
              return (
                <li key={insight.id} className="flex gap-3 py-3.5">
                  <span className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ${tone.className}`}>
                    <Icon name={tone.icon} className="size-4" title={tone.label} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[0.9375rem] leading-snug font-semibold text-ink">{insight.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">
                      {insight.body}{' '}
                      {insight.category && (
                        <Link
                          to="/dashboard/transactions"
                          search={{ period, category: insight.category }}
                          className="font-semibold whitespace-nowrap text-accent-text hover:underline"
                        >
                          See purchases<span className="sr-only"> in {CATEGORY_LABELS[insight.category]}</span>
                        </Link>
                      )}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <PlanGlance dashboard={d} period={period} />
    </div>
  )
}

/** The three budgets closest to their limit and the open goals, each on one line with a bar. */
function PlanGlance({ dashboard: d }: PaneProps) {
  const { openQuickAdd } = useQuickAdd()
  const budgets = d.budgets.rows
    .filter((r) => r.phase === 'active')
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3)
  const goals = d.goals.filter((g) => g.status !== 'done').slice(0, 2)
  const empty = budgets.length === 0 && goals.length === 0

  return (
    <section aria-labelledby="plan-title" className="mt-6">
      <PaneHeading
        id="plan-title"
        action={
          <Link to="/dashboard/budgets" className={cardLink}>
            Open <Icon name="arrow-right" className="size-4" />
          </Link>
        }
      >
        Your plan
      </PaneHeading>

      {empty ? (
        <div className="mt-2 flex items-center gap-3 rounded-control bg-surface/60 p-3">
          <p className="flex-1 text-sm text-foreground-secondary">Set a budget or a savings goal, and we’ll track it as you spend.</p>
          <Link to="/dashboard/budgets" className="btn btn-secondary shrink-0 px-3 text-sm">
            Start
          </Link>
        </div>
      ) : (
        <ul className="mt-1 divide-y divide-border-light">
          {budgets.map((row) => (
            <li key={row.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[0.9375rem] font-semibold text-ink">{row.name}</p>
                <p className="num shrink-0 text-sm text-foreground-muted">
                  {formatMoneyWhole(row.spent)} / {formatMoneyWhole(row.limit)}
                </p>
              </div>
              <div className="mt-2">
                <BudgetBar row={row} />
              </div>
              <p className="mt-1.5 text-xs">
                <BudgetStatusText row={row} />
              </p>
            </li>
          ))}
          {goals.map((row) => (
            <li key={row.goal.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[0.9375rem] font-semibold text-ink">{row.goal.name}</p>
                <p className="num shrink-0 text-sm font-semibold text-ink">{formatPercent(row.progress)}</p>
              </div>
              <div
                className="mt-2 h-2.5 w-full rounded-full bg-chart-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(row.progress * 100)}
                aria-label={`${row.goal.name} progress`}
              >
                <div className="h-full rounded-full bg-chart-bar" style={{ width: `${Math.max(row.progress > 0 ? 2 : 0, row.progress * 100)}%` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-foreground-secondary">
                <span className="num">
                  {row.goal.kind === 'save'
                    ? `${formatMoneyWhole(row.remaining)} to go`
                    : `${formatMoneyWhole(row.remaining)} still owed`}
                </span>
                <button
                  type="button"
                  className="font-semibold text-accent-text hover:underline"
                  onClick={() =>
                    openQuickAdd({ kind: row.goal.kind === 'save' ? 'saved' : 'debt', goalId: row.goal.id, direction: 'toward' })
                  }
                >
                  {row.goal.kind === 'save' ? 'Add money' : 'Log a payment'}
                  <span className="sr-only"> for {row.goal.name}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
