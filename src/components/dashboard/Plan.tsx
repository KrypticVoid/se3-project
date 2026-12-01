import { useId, useState, type FormEvent } from 'react'
import FormAlert from '~/components/ui/FormAlert'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import { CategoryIcon, Icon } from '~/components/ui/Icon'
import { MONEY_TYPING_NOTE, MoneyField, MoneyInput } from '~/components/ui/MoneyInput'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { addDays, addMonths, dateInputUnfinished, endOfMonth, formatMonthShort, monthKey, todayIso } from '~/lib/dates'
import { formatMoneyInput, formatMoneyWhole } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget, Goal } from '~/lib/spending/schema'
import { track } from '~/lib/analytics'
import {
  budgetDateBounds,
  checkBudget,
  checkGoal,
  latestGoalDate,
  NAME_MAX,
  suggestionProblem,
  type BudgetErrors,
  type GoalErrors,
} from './plan-forms'

/** After a failed submit, move focus to the first field that needs attention. */
export function focusFirstInvalid(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
}

const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : 'That didn’t save. Please try again.')

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
/** A saved amount as the text its field starts with, to the cent (1 234,56). */
const toRands = (cents: number) => formatMoneyInput(cents)

const LABEL = 'text-sm font-semibold text-ink'

/** A field's error line, read out with the field it names. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="mt-1 text-xs font-medium text-danger-text">
      {message}
    </p>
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

type BudgetDialogProps = {
  open: boolean
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
  /** Offered when editing. */
  onDelete?: (budget: Budget) => Promise<void>
  /** Opens another budget for editing instead (the one that already covers the chosen category). */
  onEditOther?: (budget: Budget) => void
}

export function BudgetDialog({ open, initial, dashboard: d, onClose, onSave, onDelete, onEditOther }: BudgetDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit budget' : 'New budget'}
      description="Purchases in its category count automatically. You can also assign purchases to it when you add them."
    >
      {/* Keyed, so switching to another budget starts its form afresh. */}
      {open && (
        <BudgetForm key={initial?.id ?? 'new'} initial={initial} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} onEditOther={onEditOther} />
      )}
    </Dialog>
  )
}

/** The monthly budget other than `self` that already covers this category, if any: one per category keeps the totals honest. */
export function monthlyBudgetFor(d: Pick<Dashboard, 'budgets'>, category: SpendingCategory | '', self?: string): Budget | undefined {
  if (!category) return undefined
  return d.budgets.rows.find((r) => r.budget.period.kind === 'monthly' && r.category === category && r.id !== self)?.budget
}

function BudgetForm({ initial, dashboard: d, onClose, onSave, onDelete, onEditOther }: Omit<BudgetDialogProps, 'open'>) {
  const ids = useId()
  const today = todayIso()
  // A new budget starts on the first category that doesn't have a monthly one yet.
  const [category, setCategory] = useState<SpendingCategory | ''>(() =>
    initial ? (initial.category ?? '') : (SPENDING_CATEGORIES.find((c) => !monthlyBudgetFor(d, c)) ?? ''),
  )
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial ? toRands(initial.limit) : '')
  const [repeat, setRepeat] = useState<'monthly' | 'dates'>(initial?.period.kind ?? 'monthly')
  const [from, setFrom] = useState(initial?.period.kind === 'dates' ? initial.period.from : today)
  const [to, setTo] = useState(initial?.period.kind === 'dates' ? initial.period.to : endOfMonth(addMonths(today, 1)))
  const [errors, setErrors] = useState<BudgetErrors>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const suggestion = category ? d.budgets.suggestions[category] : undefined
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)
  // A second monthly budget for the same category would count its spending twice.
  const existing = repeat === 'monthly' ? monthlyBudgetFor(d, category, initial?.id) : undefined
  const bounds = budgetDateBounds(today)
  /** Once a field has shown an error, it's checked again as it changes, so the message goes the moment it's fixed. */
  const clear = (field: keyof BudgetErrors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const { errors: next, limit } = checkBudget(
      { category, name, amount, repeat, from, to },
      {
        today,
        categoryTaken: Boolean(existing),
        initialDates: initial?.period.kind === 'dates' ? initial.period : undefined,
        unfinished: { from: dateInputUnfinished(form.elements.namedItem('from')), to: dateInputUnfinished(form.elements.namedItem('to')) },
      },
    )
    setErrors(next)
    if (next.category) {
      // The category comes first in the form, and its message holds the way out.
      requestAnimationFrame(() => document.getElementById(`${ids}-category`)?.focus())
      return
    }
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
          onChange={(v) => {
            setCategory(v as SpendingCategory | '')
            setErrors((e) => ({ ...e, category: undefined }))
          }}
          options={[
            ...SPENDING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
            { value: '', label: 'None: only purchases I assign to it' },
          ]}
          describedBy={existing && category ? `${ids}-category-error` : undefined}
        />
        {existing && category && (
          // Said as soon as it's picked, with the way to the one that's there; a submit then marks it as the problem.
          <p
            id={`${ids}-category-error`}
            role={errors.category ? 'alert' : undefined}
            className={`mt-1 text-xs ${errors.category ? 'font-medium text-danger-text' : 'text-foreground-secondary'}`}
          >
            {CATEGORY_LABELS[category]} already has a monthly budget.{' '}
            {onEditOther && (
              <button type="button" className="font-semibold text-accent-text hover:underline" onClick={() => onEditOther(existing)}>
                Edit that one?
              </button>
            )}
          </p>
        )}
        <div className="mt-3">
          <label htmlFor={`${ids}-name`} className={LABEL}>
            Name {category && <span className="font-normal text-foreground-muted">(optional)</span>}
          </label>
          <input
            id={`${ids}-name`}
            className="field-input mt-1"
            placeholder={category ? CATEGORY_LABELS[category] : 'e.g. Date nights, Cape Town trip'}
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value)
              clear('name')
            }}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids}-name-error` : undefined}
          />
          <FieldError id={`${ids}-name-error`} message={errors.name} />
        </div>
        <MoneyField
          id={`${ids}-amount`}
          className="mt-3"
          labelClassName={LABEL}
          label="Limit"
          data-autofocus=""
          value={amount}
          onValueChange={(text, _cents, how) => {
            setAmount(text)
            if (how === 'edited') clear('amount')
          }}
          error={errors.amount}
          hint={
            suggestion && (
              <>
                You usually spend about {formatMoneyWhole(suggestion)} a month on {CATEGORY_LABELS[category as SpendingCategory].toLowerCase()}.{' '}
                <button
                  type="button"
                  className="font-semibold text-accent-text hover:underline"
                  onClick={() => {
                    setAmount(toRands(suggestion))
                    clear('amount')
                  }}
                >
                  Use it
                </button>
              </>
            )
          }
        />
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
          <div className="mt-3 grid grid-cols-2 items-start gap-3">
            <div>
              <label htmlFor={`${ids}-from`} className={LABEL}>
                From
              </label>
              <input
                id={`${ids}-from`}
                name="from"
                type="date"
                className="field-input mt-1"
                value={from}
                min={initial?.period.kind === 'dates' && initial.period.from < bounds.earliest ? initial.period.from : bounds.earliest}
                max={bounds.latest}
                onChange={(e) => {
                  setFrom(e.target.value)
                  clear('from')
                }}
                aria-invalid={errors.from ? true : undefined}
                aria-describedby={errors.from ? `${ids}-from-error` : undefined}
              />
              <FieldError id={`${ids}-from-error`} message={errors.from} />
            </div>
            <div>
              <label htmlFor={`${ids}-to`} className={LABEL}>
                To
              </label>
              <input
                id={`${ids}-to`}
                name="to"
                type="date"
                className="field-input mt-1"
                value={to}
                min={from || bounds.earliest}
                max={initial?.period.kind === 'dates' && initial.period.to > bounds.latest ? initial.period.to : bounds.latest}
                onChange={(e) => {
                  setTo(e.target.value)
                  clear('to')
                }}
                aria-invalid={errors.to ? true : undefined}
                aria-describedby={errors.to ? `${ids}-to-error` : undefined}
              />
              <FieldError id={`${ids}-to-error`} message={errors.to} />
            </div>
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
  const [errors, setErrors] = useState<GoalErrors>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)
  const creditAccounts = d.accounts.filter((a) => a.kind === 'credit')
  // With no card left to pick, a link to one that has gone is simply dropped: there's nothing to choose instead.
  const linkTo = creditAccounts.length ? accountId : ''
  const clear = (field: keyof GoalErrors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const checked = checkGoal(
      { kind, name, target, start, dueDate, accountId: linkTo },
      {
        today,
        otherNames: d.goals.filter((g) => g.goal.id !== initial?.id).map((g) => g.goal.name),
        accountIds: creditAccounts.map((a) => a.id),
        initialDueDate: initial?.dueDate,
        dueUnfinished: dateInputUnfinished(form.elements.namedItem('due')),
      },
    )
    const next = checked.errors
    const targetCents = checked.target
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
        startAmount: kind === 'save' ? checked.start : 0,
        ...(dueDate && { dueDate }),
        ...(kind === 'debt' && linkTo && { accountId: linkTo }),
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
            // Short enough to sit whole beside its partner on a phone.
            { value: 'save', label: 'Save up' },
            { value: 'debt', label: 'Pay off a debt' },
          ]}
        />
        <div className="mt-3">
          <label htmlFor={`${ids}-name`} className={LABEL}>
            Name
          </label>
          <input
            id={`${ids}-name`}
            data-autofocus
            className="field-input mt-1"
            placeholder={kind === 'save' ? 'e.g. Holiday fund, Emergency fund' : 'e.g. Credit card, Car loan'}
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value)
              clear('name')
            }}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids}-name-error` : undefined}
          />
          <FieldError id={`${ids}-name-error`} message={errors.name} />
        </div>
        <div className={`mt-3 grid items-start gap-3 ${kind === 'save' ? 'sm:grid-cols-2' : ''}`}>
          <MoneyField
            id={`${ids}-target`}
            labelClassName={LABEL}
            label={kind === 'save' ? 'Goal amount' : 'Owed right now'}
            value={target}
            onValueChange={(text, _cents, how) => {
              setTarget(text)
              if (how === 'tidied') return
              clear('target')
              clear('start')
            }}
            error={errors.target}
          />
          {kind === 'save' && (
            <MoneyField
              id={`${ids}-start`}
              labelClassName={LABEL}
              label={
                <>
                  Already saved <span className="font-normal text-foreground-muted">(optional)</span>
                </>
              }
              value={start}
              onValueChange={(text, _cents, how) => {
                setStart(text)
                if (how === 'edited') clear('start')
              }}
              error={errors.start}
            />
          )}
        </div>
        <div className="mt-3">
          <label htmlFor={`${ids}-due`} className={LABEL}>
            {kind === 'save' ? 'Reach it by' : 'Pay it off by'} <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {[3, 6, 12].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={dueDate === months(n)}
                onClick={() => {
                  setDueDate(months(n))
                  clear('due')
                }}
                className="btn btn-secondary min-h-10 px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
              >
                {formatMonthShort(monthKey(months(n)))} ({n}m)
              </button>
            ))}
            <input
              id={`${ids}-due`}
              name="due"
              type="date"
              className="field-input min-h-10 w-[10rem] py-2"
              value={dueDate}
              min={initial?.dueDate && initial.dueDate <= today ? initial.dueDate : addDays(today, 1)}
              max={latestGoalDate(today)}
              onChange={(e) => {
                setDueDate(e.target.value)
                clear('due')
              }}
              aria-invalid={errors.due ? true : undefined}
              aria-describedby={errors.due ? `${ids}-due-error` : undefined}
            />
          </div>
          <FieldError id={`${ids}-due-error`} message={errors.due} />
        </div>
        {kind === 'debt' && creditAccounts.length > 0 && (
          <SelectField
            id={`${ids}-account`}
            label="Link a card (new purchases on it add to this debt)"
            value={accountId}
            onChange={(value) => {
              setAccountId(value)
              clear('account')
            }}
            options={[
              { value: '', label: 'Don’t link a card' },
              ...creditAccounts.map((a) => ({ value: a.id, label: `${a.name} ·· ${a.mask}` })),
            ]}
            error={errors.account}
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

/* ---------------------------------------------------- budgets from averages */

/**
 * "Budget from my averages" as a short review rather than all at once: each
 * category spent on without a monthly budget, at its three-month average
 * (rounded up to the next R 100), biggest first. Nothing is ticked to begin
 * with; the customer ticks what they want and can change any amount (changing
 * one ticks it).
 */
export function SuggestDialog({
  open,
  dashboard: d,
  onClose,
  onAdd,
}: {
  open: boolean
  dashboard: Dashboard
  onClose: () => void
  onAdd: (budgets: Budget[]) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Budget from my averages"
      description="What you usually spend a month, from the last three months. Tick the ones you want; you can change the amounts."
    >
      {open && <SuggestForm dashboard={d} onClose={onClose} onAdd={onAdd} />}
    </Dialog>
  )
}

function SuggestForm({ dashboard: d, onClose, onAdd }: { dashboard: Dashboard; onClose: () => void; onAdd: (budgets: Budget[]) => Promise<void> }) {
  const ids = useId()
  const [offers] = useState(() => suggestedBudgets(d).sort((a, b) => b.limit - a.limit))
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(offers.map((b) => [b.id, toRands(b.limit)])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  /** The row where a key was just left out, to say why there. */
  const [noted, setNoted] = useState<string | null>(null)

  const toggle = (id: string, on: boolean) => {
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
    // An unticked row isn't added, so its amount no longer needs fixing.
    if (!on) setErrors((current) => (current[id] ? { ...current, [id]: '' } : current))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const next: Record<string, string> = {}
    const chosen = offers.flatMap((b) => {
      if (!picked.has(b.id)) return []
      const read = suggestionProblem(amounts[b.id] ?? '')
      if (read.error || !read.cents) {
        next[b.id] = read.error ?? 'Enter a limit, like 3 000.'
        return []
      }
      return [{ ...b, limit: read.cents }]
    })
    setErrors(next)
    if (Object.keys(next).length) return focusFirstInvalid(form)
    if (!chosen.length) return
    setSaving(true)
    setFormError(null)
    try {
      await onAdd(chosen)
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
        <ul className="-mx-2 flex flex-col">
          {offers.map((b) => {
            const category = b.category as SpendingCategory
            const checkId = `${ids}-${b.id}-pick`
            const error = errors[b.id]
            return (
              <li key={b.id} className="rounded-control px-2 py-1.5 hover:bg-surface">
                <div className="flex items-center gap-3">
                  <input
                    id={checkId}
                    type="checkbox"
                    checked={picked.has(b.id)}
                    onChange={(e) => toggle(b.id, e.target.checked)}
                    className="size-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  <label htmlFor={checkId} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <CategoryIcon category={category} className="size-8" />
                    <span className="min-w-0 truncate text-[0.9375rem] text-foreground">{CATEGORY_LABELS[category]}</span>
                  </label>
                  <MoneyInput
                    className="w-36 shrink-0"
                    inputClassName="min-h-10 py-2"
                    aria-label={`${CATEGORY_LABELS[category]}, a month`}
                    value={amounts[b.id] ?? ''}
                    onValueChange={(text, _cents, how) => {
                      setAmounts((current) => ({ ...current, [b.id]: text }))
                      // Leaving the field only regroups it: the row's message and tick stay as they are.
                      if (how === 'tidied') return
                      setErrors((current) => (current[b.id] ? { ...current, [b.id]: '' } : current))
                      setNoted(null)
                      if (!picked.has(b.id)) toggle(b.id, true)
                    }}
                    onFiltered={() => setNoted(b.id)}
                    invalid={Boolean(error)}
                    describedBy={error ? `${checkId}-error` : noted === b.id ? `${checkId}-note` : undefined}
                  />
                </div>
                {error ? (
                  <p id={`${checkId}-error`} className="mt-1 text-right text-xs font-medium text-danger-text">
                    {error}
                  </p>
                ) : (
                  noted === b.id && (
                    <p id={`${checkId}-note`} aria-live="polite" className="mt-1 text-right text-xs text-foreground-secondary">
                      {MONEY_TYPING_NOTE}
                    </p>
                  )
                )}
              </li>
            )
          })}
        </ul>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={saving || picked.size === 0} className="btn btn-primary px-5">
          {saving ? 'Adding…' : picked.size === 0 ? 'Add budgets' : picked.size === 1 ? 'Add 1 budget' : `Add ${picked.size} budgets`}
        </button>
      </DialogFooter>
    </form>
  )
}
