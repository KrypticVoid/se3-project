import { useId, useState, type FormEvent } from 'react'
import FormAlert from '~/components/ui/FormAlert'
import { budgetStatus, PaceBar } from '~/components/charts/BudgetMeter'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import { addDays, addMonths, endOfMonth, formatDay, formatDayYear, formatMonthLong, formatMonthShort, monthKey, todayIso } from '~/lib/dates'
import { formatCount, formatMoneyWhole, formatPercent, parseRandsToCents } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { BudgetRow, Dashboard, GoalRow } from '~/lib/spending/insights'
import type { Budget, Goal } from '~/lib/spending/schema'
import { Segmented, SelectField } from './QuickAdd'
import { track } from '~/lib/analytics'

/** After a failed submit, move focus to the first field that needs attention. */
export function focusFirstInvalid(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
}

const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : 'That didn’t save. Please try again.')

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
const toRands = (cents: number) => String(Math.round(cents / 100))

/* ------------------------------------------------------------- this month */

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0)

/** "3 days to go", "1 day to go", or none. */
const daysToGo = (days: number) => `${days} ${days === 1 ? 'day' : 'days'} to go`

/**
 * The month's budgets in one frosted band, as one verdict: what's been spent
 * against them, a sentence on whether that's keeping pace with the calendar,
 * and one bar with today marked. Beside it, how many budgets are over, close,
 * or on track, with the same colours as the bars below. With no monthly
 * budgets yet, it offers to make them from the customer's averages instead.
 */
export function PlanGlance({
  dashboard: d,
  onSuggest,
  className = '',
}: {
  dashboard: Dashboard
  /** Present when budgets can be made from the 3-month averages. */
  onSuggest?: () => void
  className?: string
}) {
  const b = d.budgets
  const rows = b.rows.filter((r) => r.phase === 'active' && r.budget.period.kind === 'monthly')
  const limit = sum(rows.map((r) => r.limit))
  const spent = sum(rows.map((r) => r.spent))
  const gone = b.day / b.daysInMonth
  const used = limit > 0 ? spent / limit : 0
  const over = rows.filter((r) => r.status === 'over').length
  const near = rows.filter((r) => r.status === 'near').length
  const covered = new Set(rows.map((r) => r.category))
  const unbudgeted = sum(SPENDING_CATEGORIES.filter((c) => !covered.has(c)).map((c) => b.monthSpent[c]))
  const daysLeft = b.daysInMonth - b.day
  const left = formatMoneyWhole(sum(rows.map((r) => Math.max(0, r.remaining))))

  const tally = [
    { label: 'over budget', value: formatCount(over), dot: 'bg-danger' },
    { label: 'close to the limit', value: formatCount(near), dot: 'bg-warning' },
    { label: 'on track', value: formatCount(rows.length - over - near), dot: 'bg-chart-bar' },
    // Only worth a mention when some spending has no budget to count against.
    ...(unbudgeted > 0 ? [{ label: 'not budgeted', value: formatMoneyWhole(unbudgeted), dot: null }] : []),
  ]
  const pace: BudgetRow['status'] = spent > limit ? 'over' : used > gone + 0.05 ? 'near' : 'ok'
  const lead = 'mt-2 text-[0.9375rem] text-foreground-secondary lg:short:mt-1.5'
  const marked = pace !== 'over' && gone > 0 && gone < 1

  return (
    <section aria-labelledby="month-title" className={`glass flex flex-col px-5 py-4 sm:px-7 sm:py-5 lg:py-4 lg:short:py-3 lg:tall:py-6 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h2 id="month-title" className="pane-title">
          This month
        </h2>
        <p className="text-sm text-foreground-muted">
          {formatMonthLong(b.month)} · {daysLeft > 0 ? daysToGo(daysLeft) : 'last day'}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div className="min-w-0">
            <p className="text-sm text-foreground-muted">Spent so far</p>
            <p className="mt-1 font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
              {formatMoneyWhole(sum(Object.values(b.monthSpent)))}
            </p>
            <p className={lead}>None of it has a monthly budget yet.</p>
          </div>
          {onSuggest && (
            <button type="button" onClick={onSuggest} className="btn btn-secondary px-4 text-sm">
              <Icon name="sparkle" className="size-4" />
              Budget from my averages
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-y-5 lg:grid-cols-[minmax(0,25rem)_1px_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:short:mt-2 xl:gap-x-14">
          <div className="min-w-0">
            <p className="text-sm text-foreground-muted">Spent against your budgets</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
              <span className="font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
                {formatMoneyWhole(spent)}
              </span>
              <span className="num text-lg text-foreground-muted">of {formatMoneyWhole(limit)}</span>
            </p>
            <p className={lead}>
              {pace === 'over' ? (
                <>
                  <span className="font-medium text-danger-text">{formatMoneyWhole(spent - limit)} over</span> across your budgets.
                </>
              ) : pace === 'near' ? (
                <>
                  <span className="font-medium text-warning-text">Faster than the month</span>: {formatPercent(used)} used, with{' '}
                  {formatPercent(gone)} of the month gone.
                </>
              ) : (
                <>
                  <span className="font-medium text-success-text">On pace</span>, with {left} left
                  {daysLeft > 0 ? ` and ${daysToGo(daysLeft)}` : ' for today'}.
                </>
              )}
            </p>
            {/* The mark for today is labelled where it sits, so the bar needs no legend. */}
            <div className={`relative mt-3.5 lg:short:mt-2.5 ${marked ? 'pb-5' : ''}`}>
              <PaceBar size="md" used={used} gone={gone} status={pace} />
              {marked && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 -translate-x-1/2 text-xs leading-none text-foreground-muted"
                  style={{ left: `clamp(1rem, ${gone * 100}%, calc(100% - 1rem))` }}
                >
                  Today
                </span>
              )}
            </div>
          </div>
          <span aria-hidden="true" className="hidden h-20 w-px bg-border-light lg:block" />
          {/* Read as short phrases ("5 over budget"); the dots match the bars below. */}
          <ul aria-label="Your monthly budgets" className="flex flex-wrap gap-x-6 gap-y-1.5 sm:gap-x-10 sm:gap-y-2 xl:gap-x-14">
            {tally.map((t) => (
              <li key={t.label} className="flex items-baseline gap-2 whitespace-nowrap">
                <span aria-hidden="true" className={`size-2 shrink-0 self-center rounded-full ${t.dot ?? 'bg-transparent'}`} />
                <span className="num text-xl text-ink">{t.value}</span>
                <span className="text-[0.9375rem] text-foreground-muted">{t.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ budgets */

/**
 * One budget as one calm line and a bar: its name, then how it's going in a few
 * words. Hovering or focusing it swaps those words for what's been spent out of
 * the limit. The whole row opens it for editing.
 */
export function BudgetItem({ row, onEdit }: { row: BudgetRow; onEdit: () => void }) {
  const status = budgetStatus(row)
  const amounts = `${formatMoneyWhole(row.spent)} of ${formatMoneyWhole(row.limit)}`
  const dates = row.budget.period.kind === 'dates' ? `${formatDay(row.window.from)} – ${formatDay(row.window.to)}` : null
  const swap = 'col-start-1 row-start-1 transition-opacity duration-150'
  return (
    <li className="group relative -mx-2 rounded-control px-2 py-2.5 transition-colors hover:bg-glass lg:short:py-2 lg:tall:py-3">
      <div className="flex items-baseline justify-between gap-3">
        <button type="button" onClick={onEdit} className="row-action min-w-0 truncate text-left text-[0.9375rem] text-foreground">
          <span className="sr-only">Edit </span>
          {row.name}
          {dates && <span className="text-sm text-foreground-muted"> · {dates}</span>}
        </button>
        <span className="num grid shrink-0 justify-items-end text-sm">
          <span className={`${swap} group-focus-within:opacity-0 group-hover:opacity-0 ${status.className}`}>{status.text}</span>
          <span aria-hidden="true" className={`${swap} text-ink opacity-0 group-focus-within:opacity-100 group-hover:opacity-100`}>
            {amounts}
          </span>
        </span>
      </div>
      <PaceBar className="mt-2" used={row.ratio} gone={null} status={row.status} label={row.name} valueText={`${amounts}, ${status.text}`} />
    </li>
  )
}

/** The quiet first step of deleting, at the start of an edit dialog's footer. */
function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn btn-ghost mr-auto px-3 text-danger-text hover:text-danger-text">
      <Icon name="trash" className="size-4" />
      Delete
    </button>
  )
}

/** Deletes the thing being edited and closes the dialog, or shows why it couldn't. Null when there's nothing to delete. */
function removerFor<T>(
  initial: T | undefined,
  onDelete: ((item: T) => Promise<void>) | undefined,
  onClose: () => void,
  setBusy: (busy: boolean) => void,
  setError: (message: string | null) => void,
) {
  if (!initial || !onDelete) return null
  return async () => {
    setBusy(true)
    setError(null)
    try {
      await onDelete(initial)
      onClose()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
}

/** Delete, asked twice: the first press turns the dialog's footer into the question. */
function DeleteFooter({
  question,
  busy,
  onDelete,
  onKeep,
}: {
  question: string
  busy: boolean
  onDelete: () => void
  onKeep: () => void
}) {
  return (
    <DialogFooter>
      <p role="alert" className="mr-auto text-sm font-medium text-danger-text">
        {question}
      </p>
      <button type="button" onClick={onKeep} className="btn btn-ghost px-4" autoFocus>
        Keep
      </button>
      <button type="button" onClick={onDelete} disabled={busy} className="btn btn-danger px-4">
        {busy ? 'Deleting…' : 'Delete'}
      </button>
    </DialogFooter>
  )
}

export function BudgetDialog({
  open,
  initial,
  dashboard: d,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
  /** Offered when editing. */
  onDelete?: (budget: Budget) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit budget' : 'New budget'}
      description="Purchases in its category count automatically. You can also assign purchases to it when you add them."
    >
      {open && <BudgetForm initial={initial} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Dialog>
  )
}

function BudgetForm({
  initial,
  dashboard: d,
  onClose,
  onSave,
  onDelete,
}: {
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
  onDelete?: (budget: Budget) => Promise<void>
}) {
  const ids = useId()
  const today = todayIso()
  const [category, setCategory] = useState<SpendingCategory | ''>(initial ? (initial.category ?? '') : 'groceries')
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial ? toRands(initial.limit) : '')
  const [repeat, setRepeat] = useState<'monthly' | 'dates'>(initial?.period.kind ?? 'monthly')
  const [from, setFrom] = useState(initial?.period.kind === 'dates' ? initial.period.from : today)
  const [to, setTo] = useState(initial?.period.kind === 'dates' ? initial.period.to : endOfMonth(addMonths(today, 1)))
  const [errors, setErrors] = useState<Partial<Record<'name' | 'amount' | 'dates', string>>>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const suggestion = category ? d.budgets.suggestions[category] : undefined
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const limit = parseRandsToCents(amount)
    const next: typeof errors = {}
    if (!category && !name.trim()) next.name = 'Name it, e.g. “Date nights”, or pick a category'
    if (!limit) next.amount = 'Enter a limit in rands'
    if (repeat === 'dates' && from > to) next.dates = 'The end date must be after the start date'
    setErrors(next)
    if (Object.keys(next).length || !limit) return focusFirstInvalid(form)
    setSaving(true)
    setFormError(null)
    try {
      await onSave({
        id: initial?.id ?? newId('bud'),
        name: name.trim(),
        category: category || null,
        limit,
        period: repeat === 'monthly' ? { kind: 'monthly' } : { kind: 'dates', from, to },
      })
      track('budget_saved', { operation: initial ? 'updated' : 'created', period_type: repeat })
      onClose()
    } catch (error) {
      setFormError(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />
        <SelectField
          id={`${ids}-category`}
          label="Category"
          value={category}
          onChange={(v) => setCategory(v as SpendingCategory | '')}
          options={[
            ...SPENDING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
            { value: '', label: 'None: only purchases I assign to it' },
          ]}
        />
        <div className="mt-3">
          <label htmlFor={`${ids}-name`} className="text-sm font-semibold text-ink">
            Name {category && <span className="font-normal text-foreground-muted">(optional)</span>}
          </label>
          <input
            id={`${ids}-name`}
            className="field-input mt-1"
            placeholder={category ? CATEGORY_LABELS[category] : 'e.g. Date nights, Cape Town trip'}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids}-name-error` : undefined}
          />
          {errors.name && (
            <p id={`${ids}-name-error`} className="mt-1 text-xs font-medium text-danger-text">
              {errors.name}
            </p>
          )}
        </div>
        <div className="mt-3">
          <label htmlFor={`${ids}-amount`} className="text-sm font-semibold text-ink">
            Limit
          </label>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-foreground-muted">R</span>
            <input
              id={`${ids}-amount`}
              data-autofocus
              inputMode="decimal"
              className="field-input num pl-8"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={errors.amount ? `${ids}-amount-error` : undefined}
            />
          </div>
          {errors.amount ? (
            <p id={`${ids}-amount-error`} className="mt-1 text-xs font-medium text-danger-text">
              {errors.amount}
            </p>
          ) : (
            suggestion && (
              <p className="mt-1 text-xs text-foreground-secondary">
                You usually spend about {formatMoneyWhole(suggestion)} a month on {CATEGORY_LABELS[category as SpendingCategory].toLowerCase()}.{' '}
                <button type="button" className="font-semibold text-accent-text hover:underline" onClick={() => setAmount(toRands(suggestion))}>
                  Use it
                </button>
              </p>
            )
          )}
        </div>
        <div className="mt-3">
          <Segmented
            label="Repeats"
            value={repeat}
            onChange={(v) => setRepeat(v as 'monthly' | 'dates')}
            options={[
              { value: 'monthly', label: 'Every month' },
              { value: 'dates', label: 'Between dates' },
            ]}
          />
        </div>
        {repeat === 'dates' && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold text-ink">
              From
              <input type="date" className="field-input mt-1" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </label>
            <label className="text-sm font-semibold text-ink">
              To
              <input
                type="date"
                className="field-input mt-1"
                value={to}
                min={from}
                onChange={(e) => e.target.value && setTo(e.target.value)}
                aria-invalid={errors.dates ? true : undefined}
                aria-describedby={errors.dates ? `${ids}-dates-error` : undefined}
              />
            </label>
            {errors.dates && (
              <p id={`${ids}-dates-error`} className="col-span-2 text-xs font-medium text-danger-text">
                {errors.dates}
              </p>
            )}
          </div>
        )}
      </DialogBody>
      {deleting && remove ? (
        <DeleteFooter question="Delete this budget?" busy={saving} onDelete={remove} onKeep={() => setDeleting(false)} />
      ) : (
        <DialogFooter>
          {remove && <DeleteButton onClick={() => setDeleting(true)} />}
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary px-5">
            {saving ? 'Saving…' : initial ? 'Save budget' : 'Create budget'}
          </button>
        </DialogFooter>
      )}
    </form>
  )
}

/* -------------------------------------------------------------------- goals */

const GOAL_STATUS = {
  done: { label: 'Done', className: 'text-success-text' },
  'on-track': { label: 'On track', className: 'text-foreground-muted' },
  behind: { label: 'Behind', className: 'text-warning-text' },
  open: { label: 'No deadline', className: 'text-foreground-muted' },
} as const

/**
 * One goal, as on the overview: how far along it is, what's in it and whether
 * it's on track, with one quiet way to move it (the form it opens can also take
 * money out, or record more borrowed). Only a goal that's behind says what it
 * takes from here. The name opens it for editing (the whole row does, around
 * the button).
 */
export function GoalItem({ row, onMove, onEdit }: { row: GoalRow; onMove: () => void; onEdit: () => void }) {
  const { goal } = row
  const saving = goal.kind === 'save'
  const status = GOAL_STATUS[row.status]
  const hint =
    row.status === 'behind' && row.monthlyNeeded !== null && goal.dueDate
      ? `${formatMoneyWhole(row.monthlyNeeded)} a month ${saving ? 'gets you there' : 'clears it'} by ${formatDayYear(goal.dueDate)}`
      : null
  return (
    <li className="group relative -mx-2 rounded-control px-2 py-2.5 transition-colors hover:bg-glass lg:short:py-2 lg:tall:py-3">
      <div className="flex items-baseline justify-between gap-3">
        <button type="button" onClick={onEdit} className="row-action min-w-0 truncate text-left text-[0.9375rem] text-foreground">
          <span className="sr-only">Edit </span>
          {goal.name}
        </button>
        <span className="num shrink-0 text-sm text-ink">{formatPercent(row.progress)}</span>
      </div>
      <div
        className="mt-2 h-1.5 w-full rounded-full bg-chart-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(row.progress * 100)}
        aria-label={`${goal.name} progress`}
      >
        <div
          className={`h-full rounded-full ${row.status === 'done' ? 'bg-success' : 'bg-chart-bar'}`}
          style={{ width: `${Math.max(row.progress > 0 ? 1.5 : 0, row.progress * 100)}%` }}
        />
      </div>
      <div className="mt-1 flex min-h-8 items-center justify-between gap-3 text-xs">
        <p className="min-w-0 truncate text-foreground-muted">
          <span className="num">
            {saving ? `${formatMoneyWhole(row.current)} of ${formatMoneyWhole(goal.target)}` : `${formatMoneyWhole(row.current)} still owed`}
          </span>
          {' · '}
          <span className={status.className}>{status.label}</span>
        </p>
        {row.status !== 'done' && (
          <button type="button" onClick={onMove} className="btn btn-ghost relative z-10 -mr-2 min-h-8 shrink-0 px-2 text-xs">
            <Icon name="plus" className="size-3.5" />
            {saving ? 'Add money' : 'Record a payment'}
          </button>
        )}
      </div>
      {hint && <p className="text-xs text-foreground-muted">{hint}</p>}
    </li>
  )
}

export function GoalDialog({
  open,
  initial,
  kind,
  dashboard: d,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  initial?: Goal
  kind?: 'save' | 'debt'
  dashboard: Dashboard
  onClose: () => void
  onSave: (goal: Goal) => Promise<void>
  /** Offered when editing. */
  onDelete?: (goal: Goal) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit goal' : 'New goal'}
      description="Transactions you add move it automatically: savings fill it up, payments bring debt down."
    >
      {open && <GoalForm initial={initial} kind={kind} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Dialog>
  )
}

function GoalForm({
  initial,
  kind: initialKind,
  dashboard: d,
  onClose,
  onSave,
  onDelete,
}: {
  initial?: Goal
  kind?: 'save' | 'debt'
  dashboard: Dashboard
  onClose: () => void
  onSave: (goal: Goal) => Promise<void>
  onDelete?: (goal: Goal) => Promise<void>
}) {
  const ids = useId()
  const today = todayIso()
  const [kind, setKind] = useState<'save' | 'debt'>(initial?.kind ?? initialKind ?? 'save')
  const [name, setName] = useState(initial?.name ?? '')
  const [target, setTarget] = useState(initial ? toRands(initial.target) : '')
  const [start, setStart] = useState(initial?.startAmount ? toRands(initial.startAmount) : '')
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [accountId, setAccountId] = useState(initial?.accountId ?? '')
  const [errors, setErrors] = useState<Partial<Record<'name' | 'target' | 'start' | 'due', string>>>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)
  const creditAccounts = d.accounts.filter((a) => a.kind === 'credit')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const targetCents = parseRandsToCents(target)
    const startCents = start.trim() ? parseRandsToCents(start) : 0
    const next: typeof errors = {}
    if (!name.trim()) next.name = kind === 'save' ? 'Name it, e.g. “Holiday fund”' : 'Name it, e.g. “Credit card”'
    if (!targetCents) next.target = kind === 'save' ? 'How much do you want to save?' : 'How much do you owe?'
    if (startCents === null) next.start = 'Enter an amount in rands'
    if (dueDate && dueDate <= today) next.due = 'Pick a date in the future'
    setErrors(next)
    if (Object.keys(next).length || !targetCents) return focusFirstInvalid(form)
    setSaving(true)
    setFormError(null)
    try {
      await onSave({
        id: initial?.id ?? newId('goal'),
        name: name.trim(),
        kind,
        target: targetCents,
        startAmount: kind === 'save' ? (startCents ?? 0) : 0,
        ...(dueDate && { dueDate }),
        ...(kind === 'debt' && accountId && { accountId }),
        createdAt: initial?.createdAt ?? today,
      })
      track('goal_saved', { operation: initial ? 'updated' : 'created', goal_type: kind, has_due_date: Boolean(dueDate) })
      onClose()
    } catch (error) {
      setFormError(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  const months = (n: number) => endOfMonth(addMonths(today, n))

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />
        <Segmented
          label="What kind of goal?"
          value={kind}
          onChange={(v) => setKind(v as 'save' | 'debt')}
          options={[
            { value: 'save', label: 'Save up for something' },
            { value: 'debt', label: 'Pay off a debt' },
          ]}
        />
        <div className="mt-3">
          <label htmlFor={`${ids}-name`} className="text-sm font-semibold text-ink">
            Name
          </label>
          <input
            id={`${ids}-name`}
            data-autofocus
            className="field-input mt-1"
            placeholder={kind === 'save' ? 'e.g. Holiday fund, Emergency fund' : 'e.g. Credit card, Car loan'}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids}-name-error` : undefined}
          />
          {errors.name && (
            <p id={`${ids}-name-error`} className="mt-1 text-xs font-medium text-danger-text">
              {errors.name}
            </p>
          )}
        </div>
        <div className={`mt-3 grid gap-3 ${kind === 'save' ? 'grid-cols-2' : ''}`}>
          <div>
            <label htmlFor={`${ids}-target`} className="text-sm font-semibold text-ink">
              {kind === 'save' ? 'Goal amount' : 'Owed right now'}
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-foreground-muted">R</span>
              <input
                id={`${ids}-target`}
                inputMode="decimal"
                className="field-input num pl-8"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                aria-invalid={errors.target ? true : undefined}
                aria-describedby={errors.target ? `${ids}-target-error` : undefined}
              />
            </div>
            {errors.target && (
              <p id={`${ids}-target-error`} className="mt-1 text-xs font-medium text-danger-text">
                {errors.target}
              </p>
            )}
          </div>
          {kind === 'save' && (
            <div>
              <label htmlFor={`${ids}-start`} className="text-sm font-semibold text-ink">
                Already saved
              </label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-foreground-muted">R</span>
                <input
                  id={`${ids}-start`}
                  inputMode="decimal"
                  className="field-input num pl-8"
                  placeholder="0"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  aria-invalid={errors.start ? true : undefined}
                  aria-describedby={errors.start ? `${ids}-start-error` : undefined}
                />
              </div>
              {errors.start && (
                <p id={`${ids}-start-error`} className="mt-1 text-xs font-medium text-danger-text">
                  {errors.start}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="mt-3">
          <label htmlFor={`${ids}-due`} className="text-sm font-semibold text-ink">
            {kind === 'save' ? 'Reach it by' : 'Pay it off by'} <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {[3, 6, 12].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={dueDate === months(n)}
                onClick={() => setDueDate(months(n))}
                className="btn btn-secondary min-h-10 px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
              >
                {formatMonthShort(monthKey(months(n)))} ({n}m)
              </button>
            ))}
            <input
              id={`${ids}-due`}
              type="date"
              className="field-input min-h-10 w-[10rem] py-2"
              value={dueDate}
              min={addDays(today, 1)}
              onChange={(e) => setDueDate(e.target.value)}
              aria-invalid={errors.due ? true : undefined}
              aria-describedby={errors.due ? `${ids}-due-error` : undefined}
            />
          </div>
          {errors.due && (
            <p id={`${ids}-due-error`} className="mt-1 text-xs font-medium text-danger-text">
              {errors.due}
            </p>
          )}
        </div>
        {kind === 'debt' && creditAccounts.length > 0 && (
          <SelectField
            id={`${ids}-account`}
            label="Link a card (new purchases on it add to this debt)"
            value={accountId}
            onChange={setAccountId}
            options={[
              { value: '', label: 'Don’t link a card' },
              ...creditAccounts.map((a) => ({ value: a.id, label: `${a.name} ·· ${a.mask}` })),
            ]}
          />
        )}
      </DialogBody>
      {deleting && remove ? (
        <DeleteFooter question="Delete this goal? Its transactions stay." busy={saving} onDelete={remove} onKeep={() => setDeleting(false)} />
      ) : (
        <DialogFooter>
          {remove && <DeleteButton onClick={() => setDeleting(true)} />}
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary px-5">
            {saving ? 'Saving…' : initial ? 'Save goal' : 'Create goal'}
          </button>
        </DialogFooter>
      )}
    </form>
  )
}

/** Monthly category budgets from the customer's three-month averages, for categories without one. */
export function suggestedBudgets(d: Dashboard): Budget[] {
  const covered = new Set(d.budgets.rows.filter((r) => r.budget.period.kind === 'monthly').map((r) => r.category))
  return SPENDING_CATEGORIES.flatMap((category) => {
    const limit = d.budgets.suggestions[category]
    if (!limit || covered.has(category)) return []
    return [{ id: newId('bud'), name: '', category, limit, period: { kind: 'monthly' as const } }]
  })
}
