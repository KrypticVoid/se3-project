import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import PaceLine, { bucketLabel, LineKey } from '~/components/charts/PaceLine'
import { Icon, type IconName } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { formatWeekday } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatPercent } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard, Insight, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { cardLink, EmptyState } from './parts'

type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }

/** How many rows a breakdown shows before "Show all". */
const FIRST_ROWS = 5

/** Height of the chart and of its table view: wider than tall, the way a line over time reads best. */
const CHART_HEIGHT = 'h-44 lg:h-48 lg:short:h-40'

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

/** "25% more than the same days last month": the words carry the meaning, the colour only echoes it. */
function ChangeSentence({ d }: { d: Dashboard }) {
  const change = d.totals.spent.change
  const className = 'mt-3 text-base text-foreground-secondary'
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

/** The one number, a sentence about it, and the few facts behind it on a single quiet line. */
export function Lead({ dashboard: d, className = '' }: PaneProps) {
  const recurring = Math.min(d.series.recurring, d.totals.spent.current)
  const facts = [
    { label: 'Money in', value: formatMoneyWhole(d.totals.income.current) },
    { label: 'Per day', value: formatMoneyWhole(d.totals.dailyAverage.current) },
    { label: 'Purchases', value: formatCount(d.totals.purchases.current) },
    ...(recurring > 0 ? [{ label: 'Recurring', value: formatMoneyWhole(recurring) }] : []),
  ]
  return (
    <section aria-labelledby="lead-title" className={`flex-col ${className}`}>
      <h2 id="lead-title" className="pane-title">
        Spent, {d.window.label}
      </h2>
      <p className="mt-1.5 font-display text-[3rem] leading-none font-normal tracking-tight text-ink sm:text-[3.75rem] sm:short:text-[3.25rem]">
        {formatMoneyWhole(d.totals.spent.current)}
      </p>
      <ChangeSentence d={d} />
      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {facts.map((f) => (
          <div key={f.label} className="flex items-baseline gap-1.5 whitespace-nowrap">
            <dt className="text-foreground-muted">{f.label}</dt>
            <dd className="num text-foreground">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** How the spending added up over the period, against the period before. */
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
        </p>
      </div>
    </div>
  )
}

/**
 * One note at a time, stepped through with the arrows on the title line. Every
 * note sits in the same grid cell, so the panel is as tall as the longest and
 * never jumps while stepping.
 */
export function Notes({ dashboard: d, period, className = '' }: PaneProps) {
  const [index, setIndex] = useState(0)
  const notes = d.insights
  const count = notes.length
  const at = Math.min(index, Math.max(0, count - 1))
  const step = (by: number) => setIndex((at + by + count) % count)

  return (
    <section aria-labelledby="notes-title" className={`glass shrink-0 flex-col px-5 pt-2.5 pb-4 lg:self-start ${className}`}>
      <PaneHeading
        id="notes-title"
        action={
          count > 1 && (
            <div className="-mr-2 flex items-center gap-0.5">
              <span className="num mr-1 text-xs text-foreground-muted" aria-hidden="true">
                {at + 1} of {count}
              </span>
              <button type="button" className="btn btn-ghost size-8 min-h-8 p-0" aria-label="Previous note" onClick={() => step(-1)}>
                <Icon name="chevron-left" className="size-4" />
              </button>
              <button type="button" className="btn btn-ghost size-8 min-h-8 p-0" aria-label="Next note" onClick={() => step(1)}>
                <Icon name="chevron-right" className="size-4" />
              </button>
            </div>
          )
        }
      >
        Worth knowing
      </PaneHeading>
      {count === 0 ? (
        <p className="mt-1 text-[0.9375rem] text-foreground-secondary">Nothing unusual. Your spending looks steady.</p>
      ) : (
        <div className="mt-1.5 grid" aria-live="polite">
          {notes.map((insight, i) => (
            <div
              key={insight.id}
              className={`[grid-area:1/1] ${i === at ? '' : 'invisible'}`}
              aria-hidden={i !== at}
              {...(count > 1 && i === at ? { role: 'group', 'aria-label': `Note ${at + 1} of ${count}` } : {})}
            >
              <InsightItem insight={insight} period={period} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Budgets and goals in a sentence, with the full plan a link away. */
export function PlanLine({ dashboard: d, className = '' }: PaneProps) {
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
    <section aria-labelledby="plan-title" className={`shrink-0 border-t border-border-light pt-3 ${className}`}>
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
        {parts.length ? `${parts.join('. ')}.` : 'Set a budget or a savings goal to track as you spend.'}
      </p>
    </section>
  )
}

type BreakdownTab = 'categories' | 'merchants' | 'recurring'

/** One ranked bar: the name, a bar scaled to the biggest, and the amount at its tip. */
function BarRow({ name, amount, ratio, title }: { name: ReactNode; amount: number; ratio: number; title?: string }) {
  return (
    <span className="grid h-9 grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-center gap-x-4" title={title}>
      <span className="truncate text-[0.9375rem] text-foreground">{name}</span>
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-2 shrink-0 rounded-r-[4px] bg-chart-bar"
          style={{ width: `max(3px, calc((100% - 5.5rem) * ${ratio}))` }}
        />
        <span className="num text-sm whitespace-nowrap text-ink">{formatMoneyWhole(amount)}</span>
      </span>
    </span>
  )
}

/** Where the money went: the biggest few as ranked bars, by category, merchant or recurring payment. */
export function WhereItWent({ dashboard: d, period, className = '' }: PaneProps) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const [all, setAll] = useState(false)
  const total = { categories: d.categories.length, merchants: d.merchants.length, recurring: d.recurring.payments.length }[tab]
  const shown = all ? Infinity : FIRST_ROWS
  const maxCategory = Math.max(...d.categories.map((c) => c.spent), 1)
  const maxMerchant = Math.max(...d.merchants.map((m) => m.spent), 1)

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
        }
      >
        Where it went
      </PaneHeading>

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
                    className="block rounded-control px-2 hover:bg-glass"
                    aria-label={`${CATEGORY_LABELS[row.category]}: ${formatMoneyWhole(row.spent)}, ${formatPercent(row.share)} of spending`}
                  >
                    <BarRow
                      name={CATEGORY_LABELS[row.category]}
                      amount={row.spent}
                      ratio={row.spent / maxCategory}
                      title={`${formatPercent(row.share)} of spending`}
                    />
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
                <li key={m.merchant}>
                  <BarRow
                    name={m.merchant}
                    amount={m.spent}
                    ratio={m.spent / maxMerchant}
                    title={`${m.count} ${m.count === 1 ? 'visit' : 'visits'}`}
                  />
                </li>
              ))}
            </ol>
          ))}

        {tab === 'recurring' &&
          (d.recurring.payments.length === 0 ? (
            <p className="py-2 text-sm text-foreground-secondary">No regular debit orders or subscriptions found yet.</p>
          ) : (
            <ul className="flex flex-col">
              {d.recurring.payments.slice(0, shown).map((p) => (
                <li key={p.merchant} className="flex h-9 items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-foreground">
                    {p.merchant}{' '}
                    <span className="text-sm text-foreground-muted">
                      · next {formatWeekday(p.nextDate)}
                      {p.previousAmount !== null && <span className="text-warning-text"> · was {formatMoneyWhole(p.previousAmount)}</span>}
                    </span>
                  </span>
                  <span className="num text-sm text-ink">{formatMoneyWhole(p.amount)}</span>
                </li>
              ))}
            </ul>
          ))}

        <div className="mt-1 flex min-h-8 items-center justify-between gap-3">
          {total > FIRST_ROWS ? (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
              className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-accent-text hover:underline"
            >
              {all ? 'Show fewer' : `Show all ${total}`}
              <Icon name="chevron-down" className={`size-4 transition-transform ${all ? 'rotate-180' : ''}`} />
            </button>
          ) : (
            <span />
          )}
          {tab === 'recurring' && d.recurring.payments.length > 0 && (
            <span className="text-sm text-foreground-muted">{formatMoneyWhole(d.recurring.monthlyTotal)} a month in all</span>
          )}
        </div>
      </div>
    </section>
  )
}
