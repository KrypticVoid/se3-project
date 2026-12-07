import { useState } from 'react'
import { addMonths, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import { extraSteps, formatRate, monthsText, payMore, paymentToClear } from '~/lib/spending/interest'
import type { GoalRow } from '~/lib/spending/insights'

const CHIP =
  'btn btn-secondary min-h-9 px-3 text-sm max-lg:min-h-11 aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text'

const monthOf = (date: IsoDate) => formatMonthYearShort(monthKey(date))

/** What a debt costs in interest, and what paying a little more each month would change. */
export function InterestPlan({ row, asOf, onEdit }: { row: GoalRow; asOf: IsoDate; onEdit: () => void }) {
  const interest = row.interest
  const steps = interest?.payoff && interest.payment ? extraSteps(interest.payment) : []
  // An index, so a changed payment keeps the same kind of step picked.
  const [picked, setPicked] = useState<number | null>(1)
  const extra = picked === null ? null : (steps[Math.min(picked, steps.length - 1)] ?? null)
  if (row.goal.kind !== 'debt' || row.remaining <= 0) return null

  if (!interest) {
    return (
      <p className="mb-5 text-sm text-foreground-muted lg:short:mb-3">
        <button type="button" onClick={onEdit} className="inline-action font-medium text-accent-text hover:underline">
          Add its interest rate
        </button>{' '}
        to see what it costs you, and how much paying it off sooner saves.
      </p>
    )
  }

  const { rate, owed, payment, payoff } = interest
  const inAYear = paymentToClear(owed, rate, 12)
  let course: string
  if (payment !== null && payoff && interest.clearsOn) {
    const from = interest.paymentFrom === 'planned' ? 'as planned' : 'at your recent pace'
    course = `Paying ${formatMoneyWhole(payment)} a month ${from}, it’s clear by ${monthOf(interest.clearsOn)}, with about ${formatMoneyWhole(payoff.interest)} in interest on the way.`
  } else if (payment !== null) {
    course = `${formatMoneyWhole(payment)} a month doesn’t cover the interest, so it isn’t going down. About ${formatMoneyWhole(inAYear)} a month would clear it in a year.`
  } else if (interest.toClearByDue && row.goal.dueDate) {
    course = `About ${formatMoneyWhole(interest.toClearByDue)} a month clears it by ${monthOf(row.goal.dueDate)}, interest included.`
  } else {
    course = `About ${formatMoneyWhole(inAYear)} a month would clear it in a year, interest included.`
  }

  const change = payment !== null && extra !== null ? payMore(owed, rate, payment, { extra }) : null
  const sooner = change?.after && change.monthsSooner !== null && change.interestSaved !== null ? change : null

  return (
    <section aria-labelledby="interest-title" className="mb-5 border-t border-border-light pt-4 lg:short:mb-3 lg:short:pt-3">
      <p className="text-md text-ink">
        <span id="interest-title" className="pane-title mr-2">
          Interest
        </span>
        About <span className="num">{formatMoneyWhole(interest.perMonth)}</span> a month, at {formatRate(rate)} a year.
      </p>
      <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-foreground-secondary">{course}</p>

      {steps.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="group" aria-label="Pay more each month" className="flex flex-wrap gap-1.5">
            {steps.map((step, index) => (
              <button key={step} type="button" aria-pressed={extra === step} onClick={() => setPicked(extra === step ? null : index)} className={CHIP}>
                +{formatMoneyWhole(step)}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="min-w-0 flex-1 basis-60 text-sm text-ink">
            {sooner?.after && extra !== null ? (
              <>
                Clear by {monthOf(addMonths(asOf, sooner.after.months))}
                {sooner.monthsSooner ? `, ${monthsText(sooner.monthsSooner)} sooner` : ''}, saving about{' '}
                <span className="num">{formatMoneyWhole(sooner.interestSaved ?? 0)}</span>.
              </>
            ) : (
              <span className="text-foreground-muted">Pick an amount to pay on top each month.</span>
            )}
          </p>
        </div>
      )}
    </section>
  )
}
