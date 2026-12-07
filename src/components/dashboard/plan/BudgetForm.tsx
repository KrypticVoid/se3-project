import { useId, useState, type FormEvent } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FormAlert } from '~/components/ui/FormAlert'
import { MoneyField } from '~/components/ui/MoneyField'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { track } from '~/lib/analytics'
import { addMonths, dateInputUnfinished, endOfMonth, todayIso } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import { formatMoneyWhole } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { budgetDateBounds, newId } from '~/lib/spending/plan-rules'
import type { Budget } from '~/lib/spending/schema'
import { DeleteButton } from './DeleteButton'
import { DeleteFooter } from './DeleteFooter'
import { focusFirstInvalid } from './focus-first-invalid'
import { FIELD_LABEL } from './plan-classes'
import {
  checkBudget,
  monthlyBudgetFor,
  NAME_MAX,
  removerFor,
  SAVE_FAILED,
  toRands,
  type BudgetErrors,
} from './plan-forms'

export type BudgetFormProps = {
  initial?: Budget
  dashboard: Dashboard
  onClose: () => void
  onSave: (budget: Budget) => Promise<void>
  /** Offered when editing. */
  onDelete?: (budget: Budget) => Promise<void>
  /** Opens the budget that already covers the chosen category instead. */
  onEditOther?: (budget: Budget) => void
}

export function BudgetForm({ initial, dashboard: d, onClose, onSave, onDelete, onEditOther }: BudgetFormProps) {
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
      setFormError(errorText(error, SAVE_FAILED))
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
            setCategory(v)
            setErrors((e) => ({ ...e, category: undefined }))
          }}
          options={[
            ...SPENDING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
            { value: '', label: 'None: only purchases I assign to it' },
          ]}
          describedBy={existing && category ? `${ids}-category-error` : undefined}
        />
        {existing && category && (
          // Said as soon as it's picked; a submit then marks it as the problem.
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
        <Field
          id={`${ids}-name`}
          className="mt-3"
          labelClassName={FIELD_LABEL}
          label={<>Name {category && <span className="font-normal text-foreground-muted">(optional)</span>}</>}
          placeholder={category ? CATEGORY_LABELS[category] : 'e.g. Date nights, Cape Town trip'}
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value)
            clear('name')
          }}
          error={errors.name}
        />
        <MoneyField
          id={`${ids}-amount`}
          className="mt-3"
          labelClassName={FIELD_LABEL}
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
            onChange={(v) => setRepeat(v)}
            options={[
              { value: 'monthly', label: 'Every month' },
              { value: 'dates', label: 'Between dates' },
            ]}
          />
        </div>
        {repeat === 'dates' && (
          <div className="mt-3 grid grid-cols-2 items-start gap-3">
            <Field
              id={`${ids}-from`}
              name="from"
              type="date"
              labelClassName={FIELD_LABEL}
              label="From"
              value={from}
              min={initial?.period.kind === 'dates' && initial.period.from < bounds.earliest ? initial.period.from : bounds.earliest}
              max={bounds.latest}
              onChange={(e) => {
                setFrom(e.target.value)
                clear('from')
              }}
              error={errors.from}
            />
            <Field
              id={`${ids}-to`}
              name="to"
              type="date"
              labelClassName={FIELD_LABEL}
              label="To"
              value={to}
              min={from || bounds.earliest}
              max={initial?.period.kind === 'dates' && initial.period.to > bounds.latest ? initial.period.to : bounds.latest}
              onChange={(e) => {
                setTo(e.target.value)
                clear('to')
              }}
              error={errors.to}
            />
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
