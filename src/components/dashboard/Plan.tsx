import { usePostHog } from '@posthog/react'
import { useId, useState, type FormEvent } from 'react'
import FormAlert from '~/components/ui/FormAlert'
import { BudgetBar, BudgetStatusText } from '~/components/charts/BudgetMeter'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import { CategoryIcon, Icon } from '~/components/ui/Icon'
import { addDays, addMonths, endOfMonth, formatDayYear, formatMonthShort, monthKey, todayIso } from '~/lib/dates'
import { formatMoneyWhole, formatPercent, parseRandsToCents } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { BudgetRow, Dashboard, GoalRow } from '~/lib/spending/insights'
import type { Budget, Goal } from '~/lib/spending/schema'
import { Segmented, SelectField } from './QuickAdd'

/** After a failed submit, move focus to the first field that needs attention. */
export function focusFirstInvalid(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
}

const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : 'That didn’t save. Please try again.')

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
const toRands = (cents: number) => String(Math.round(cents / 100))

/* ------------------------------------------------------------------ budgets */

export function BudgetItem({
  row,
  onEdit,
  onDelete,
}: {
  row: BudgetRow
  onEdit?: () => void
  onDelete?: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        {row.category ? (
          <CategoryIcon category={row.category} className="size-9" />
        ) : (
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-bg text-accent-text">
            <Icon name="flag" className="size-[55%]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate font-semibold text-ink">{row.name}</p>
            <p className="num shrink-0 text-sm text-foreground-secondary">
              {formatMoneyWhole(row.spent)} <span className="text-foreground-muted">/ {formatMoneyWhole(row.limit)}</span>
            </p>
          </div>
          <p className="truncate text-xs text-foreground-muted">
            {row.periodLabel}
            {row.category === null ? ' · only what you assign' : ''}
            {row.phase === 'upcoming' && ` · starts ${formatDayYear(row.window.from)}`}
            {row.phase === 'ended' && ' · ended'}
          </p>
          <div className="mt-2">
            <BudgetBar row={row} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs">
            <BudgetStatusText row={row} />
            {(onEdit || onDelete) && !confirming && (
              <span className="flex gap-1">
                {onEdit && (
                  <button type="button" onClick={onEdit} className="btn btn-ghost size-8 min-h-8 p-0" aria-label={`Edit ${row.name}`}>
                    <Icon name="pencil" className="size-4" />
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="btn btn-ghost size-8 min-h-8 p-0"
                    aria-label={`Delete ${row.name}`}
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                )}
              </span>
            )}
          </div>
          {confirming && onDelete && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger-text">
              <span className="mr-auto font-semibold">Delete this budget?</span>
              <button type="button" onClick={onDelete} className="btn btn-danger min-h-8 px-3 text-xs">
                Delete
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
                Keep
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

export function BudgetDialog({
  open,
  initial,
  dashboard: d,
  onClose,
  onSave,
}: {
  open: boolean
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit budget' : 'New budget'}
      description="Purchases in its category count automatically. You can also assign purchases to it when you add them."
    >
      {open && <BudgetForm initial={initial} dashboard={d} onClose={onClose} onSave={onSave} />}
    </Dialog>
  )
}

function BudgetForm({
  initial,
  dashboard: d,
  onClose,
  onSave,
}: {
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
}) {
  const posthog = usePostHog()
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
  const suggestion = category ? d.budgets.suggestions[category] : undefined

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
      posthog.capture('budget_saved', {
        operation: initial ? 'updated' : 'created',
        category: category || 'custom',
        period_type: repeat,
      })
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
      <DialogFooter>
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary px-5">
          {saving ? 'Saving…' : initial ? 'Save budget' : 'Create budget'}
        </button>
      </DialogFooter>
    </form>
  )
}

/* -------------------------------------------------------------------- goals */

const GOAL_STATUS = {
  done: { icon: 'check', label: 'Done', className: 'text-success-text' },
  'on-track': { icon: 'check', label: 'On track', className: 'text-success-text' },
  behind: { icon: 'alert', label: 'Behind', className: 'text-warning-text' },
  open: { icon: 'flag', label: 'No deadline', className: 'text-foreground-secondary' },
} as const

export function GoalItem({
  row,
  accountLabel,
  onMove,
  onEdit,
  onDelete,
}: {
  row: GoalRow
  accountLabel?: string
  onMove?: (direction: 'toward' | 'away') => void
  onEdit?: () => void
  onDelete?: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const { goal } = row
  const saving = goal.kind === 'save'
  const status = GOAL_STATUS[row.status]
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span
          className={`inline-flex size-9 shrink-0 items-center justify-center rounded-control ${
            saving ? 'bg-success-soft text-success-text' : 'bg-warning-soft text-warning-text'
          }`}
        >
          <Icon name={saving ? 'savings' : 'debt'} className="size-[55%]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate font-semibold text-ink">{goal.name}</p>
            <p className="num shrink-0 text-sm font-semibold text-ink">{formatPercent(row.progress)}</p>
          </div>
          <p className="truncate text-xs text-foreground-muted">
            {saving ? 'Saving up' : 'Paying off'}
            {goal.dueDate && ` · by ${formatDayYear(goal.dueDate)}`}
            {accountLabel && ` · tracks ${accountLabel}`}
          </p>
          <div
            className="mt-2 h-2.5 w-full rounded-full bg-chart-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(row.progress * 100)}
            aria-label={`${goal.name} progress`}
          >
            <div
              className={`h-full rounded-full ${row.status === 'done' ? 'bg-success' : 'bg-chart-bar'}`}
              style={{ width: `${Math.max(row.progress > 0 ? 2 : 0, row.progress * 100)}%` }}
            />
          </div>
          <p className="num mt-1 text-xs text-foreground-secondary">
            {saving
              ? `${formatMoneyWhole(row.current)} of ${formatMoneyWhole(goal.target)} saved`
              : `${formatMoneyWhole(row.current)} still owed of ${formatMoneyWhole(goal.target)}`}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={`inline-flex items-center gap-1 font-semibold ${status.className}`}>
              <Icon name={status.icon} className="size-3.5" />
              {status.label}
              {row.monthlyNeeded !== null && row.status !== 'done' && (
                <span className="font-normal text-foreground-secondary">
                  · {formatMoneyWhole(row.monthlyNeeded)}/month {saving ? 'to get there' : 'to clear it'}
                </span>
              )}
            </span>
            {!confirming && (
              <span className="flex items-center gap-1">
                {onMove && (
                  <>
                    <button type="button" onClick={() => onMove('toward')} className="btn btn-secondary min-h-8 px-2.5 text-xs">
                      <Icon name="plus" className="size-3.5" />
                      {saving ? 'Add money' : 'Record payment'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onMove('away')}
                      className="btn btn-ghost min-h-8 px-2 text-xs"
                      title={saving ? 'Took money out' : 'Borrowed more'}
                    >
                      <Icon name="minus" className="size-3.5" />
                      <span className="sr-only sm:not-sr-only">{saving ? 'Take out' : 'Borrowed'}</span>
                    </button>
                  </>
                )}
                {onEdit && (
                  <button type="button" onClick={onEdit} className="btn btn-ghost size-8 min-h-8 p-0" aria-label={`Edit ${goal.name}`}>
                    <Icon name="pencil" className="size-4" />
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="btn btn-ghost size-8 min-h-8 p-0"
                    aria-label={`Delete ${goal.name}`}
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                )}
              </span>
            )}
          </div>
          {confirming && onDelete && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger-text">
              <span className="mr-auto font-semibold">Delete this goal? Its transactions stay.</span>
              <button type="button" onClick={onDelete} className="btn btn-danger min-h-8 px-3 text-xs">
                Delete
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
                Keep
              </button>
            </div>
          )}
        </div>
      </div>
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
}: {
  open: boolean
  initial?: Goal
  kind?: 'save' | 'debt'
  dashboard: Dashboard
  onClose: () => void
  onSave: (goal: Goal) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit goal' : 'New goal'}
      description="Transactions you add move it automatically: savings fill it up, payments bring debt down."
    >
      {open && <GoalForm initial={initial} kind={kind} dashboard={d} onClose={onClose} onSave={onSave} />}
    </Dialog>
  )
}

function GoalForm({
  initial,
  kind: initialKind,
  dashboard: d,
  onClose,
  onSave,
}: {
  initial?: Goal
  kind?: 'save' | 'debt'
  dashboard: Dashboard
  onClose: () => void
  onSave: (goal: Goal) => Promise<void>
}) {
  const posthog = usePostHog()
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
      posthog.capture('goal_saved', {
        operation: initial ? 'updated' : 'created',
        goal_type: kind,
        has_due_date: Boolean(dueDate),
      })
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
      <DialogFooter>
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary px-5">
          {saving ? 'Saving…' : initial ? 'Save goal' : 'Create goal'}
        </button>
      </DialogFooter>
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
