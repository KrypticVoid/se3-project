import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useState } from 'react'
import { addMonths, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import { extraSteps, formatRate, monthsText, payMore, paymentToClear } from '~/lib/spending/interest'
import type { GoalRow } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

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
        <ParaglideMessage
          message={messages.plan_interest_add_rate}
          markup={{
            action: ({ children }) => (
              <button type="button" onClick={onEdit} className="inline-action font-medium text-accent-text hover:underline">
                {children}
              </button>
            ),
          }}
        />
      </p>
    )
  }

  const { rate, owed, payment, payoff } = interest
  const inAYear = paymentToClear(owed, rate, 12)
  let course: string
  if (payment !== null && payoff && interest.clearsOn) {
    const inputs = { payment: formatMoneyWhole(payment), date: monthOf(interest.clearsOn), interest: formatMoneyWhole(payoff.interest) }
    course = interest.paymentFrom === 'planned' ? messages.plan_interest_course_planned(inputs) : messages.plan_interest_course_pace(inputs)
  } else if (payment !== null) {
    course = messages.plan_interest_course_not_covered({ payment: formatMoneyWhole(payment), amount: formatMoneyWhole(inAYear) })
  } else if (interest.toClearByDue && row.goal.dueDate) {
    course = messages.plan_interest_course_by_due({ amount: formatMoneyWhole(interest.toClearByDue), date: monthOf(row.goal.dueDate) })
  } else {
    course = messages.plan_interest_course_in_a_year({ amount: formatMoneyWhole(inAYear) })
  }

  const change = payment !== null && extra !== null ? payMore(owed, rate, payment, { extra }) : null
  const sooner = change?.after && change.monthsSooner !== null && change.interestSaved !== null ? change : null
  const clearBy =
    sooner?.after && extra !== null
      ? { date: monthOf(addMonths(asOf, sooner.after.months)), amount: formatMoneyWhole(sooner.interestSaved ?? 0) }
      : null

  return (
    <section aria-labelledby="interest-title" className="mb-5 border-t border-border-light pt-4 lg:short:mb-3 lg:short:pt-3">
      <p className="text-md text-ink">
        <span id="interest-title" className="pane-title mr-2">
          {messages.plan_interest_title()}
        </span>
        <ParaglideMessage
          message={messages.plan_interest_per_month}
          inputs={{ amount: formatMoneyWhole(interest.perMonth), rate: formatRate(rate) }}
          markup={{ num: ({ children }) => <span className="num">{children}</span> }}
        />
      </p>
      <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-foreground-secondary">{course}</p>

      {steps.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="group" aria-label={messages.plan_interest_extra_label()} className="flex flex-wrap gap-1.5">
            {steps.map((step, index) => (
              <button key={step} type="button" aria-pressed={extra === step} onClick={() => setPicked(extra === step ? null : index)} className={CHIP}>
                +{formatMoneyWhole(step)}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="min-w-0 flex-1 basis-60 text-sm text-ink">
            {clearBy && sooner?.monthsSooner ? (
              <ParaglideMessage
                message={messages.plan_interest_extra_result_sooner}
                inputs={{ ...clearBy, duration: monthsText(sooner.monthsSooner) }}
                markup={{ num: ({ children }) => <span className="num">{children}</span> }}
              />
            ) : clearBy ? (
              <ParaglideMessage
                message={messages.plan_interest_extra_result}
                inputs={clearBy}
                markup={{ num: ({ children }) => <span className="num">{children}</span> }}
              />
            ) : (
              <span className="text-foreground-muted">{messages.plan_interest_extra_hint()}</span>
            )}
          </p>
        </div>
      )}
    </section>
  )
}
