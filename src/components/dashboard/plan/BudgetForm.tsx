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
import * as messages from '~/paraglide/messages.js'
import { DeleteButton } from './DeleteButton'
import { DeleteFooter } from './DeleteFooter'
import { focusFirstInvalid } from './focus-first-invalid'
import { FIELD_LABEL } from './plan-classes'
import { checkBudget, monthlyBudgetFor, NAME_MAX, removerFor, toRands, type BudgetErrors } from './plan-forms'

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

export function BudgetForm({ initial, dashboard, onClose, onSave, onDelete, onEditOther }: BudgetFormProps) {
  const ids = useId()
  const today = todayIso()
  // A new budget starts on the first category that doesn't have a monthly one yet.
  const [category, setCategory] = useState<SpendingCategory | ''>(() =>
    initial ? (initial.category ?? '') : (SPENDING_CATEGORIES.find((candidate) => !monthlyBudgetFor(dashboard, candidate)) ?? ''),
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
  const suggestion = category ? dashboard.budgets.suggestions[category] : undefined
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)
  // A second monthly budget for the same category would count its spending twice.
  const existing = repeat === 'monthly' ? monthlyBudgetFor(dashboard, category, initial?.id) : undefined
  const bounds = budgetDateBounds(today)
  const clear = (field: keyof BudgetErrors) => setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous))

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
      setFormError(errorText(error, messages.plan_form_save_failed()))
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
          label={messages.plan_budget_category_label()}
          value={category}
          onChange={(next) => {
            setCategory(next)
            setErrors((previous) => ({ ...previous, category: undefined }))
          }}
          options={[
            ...SPENDING_CATEGORIES.map((item) => ({ value: item, label: CATEGORY_LABELS[item] })),
            { value: '', label: messages.plan_budget_category_none() },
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
            {messages.plan_budget_category_taken({ category: CATEGORY_LABELS[category] })}{' '}
            {onEditOther && (
              <button type="button" className="font-semibold text-accent-text hover:underline" onClick={() => onEditOther(existing)}>
                {messages.plan_budget_category_edit_other()}
              </button>
            )}
          </p>
        )}
        <Field
          id={`${ids}-name`}
          className="mt-3"
          labelClassName={FIELD_LABEL}
          label={
            <>
              {messages.plan_form_name_label()} {category && <span className="font-normal text-foreground-muted">{messages.plan_form_optional()}</span>}
            </>
          }
          placeholder={category ? CATEGORY_LABELS[category] : messages.plan_budget_name_placeholder()}
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          onChange={(event) => {
            setName(event.target.value)
            clear('name')
          }}
          error={errors.name}
        />
        <MoneyField
          id={`${ids}-amount`}
          className="mt-3"
          labelClassName={FIELD_LABEL}
          label={messages.plan_budget_limit_label()}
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
                {messages.plan_budget_limit_usual({
                  amount: formatMoneyWhole(suggestion),
                  category: CATEGORY_LABELS[category as SpendingCategory].toLowerCase(),
                })}{' '}
                <button
                  type="button"
                  className="font-semibold text-accent-text hover:underline"
                  onClick={() => {
                    setAmount(toRands(suggestion))
                    clear('amount')
                  }}
                >
                  {messages.plan_budget_limit_use()}
                </button>
              </>
            )
          }
        />
        <div className="mt-3">
          <Segmented
            label={messages.plan_budget_repeat_label()}
            value={repeat}
            onChange={(next) => setRepeat(next)}
            options={[
              { value: 'monthly', label: messages.plan_budget_repeat_monthly() },
              { value: 'dates', label: messages.plan_budget_repeat_dates() },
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
              label={messages.plan_budget_from_label()}
              value={from}
              min={initial?.period.kind === 'dates' && initial.period.from < bounds.earliest ? initial.period.from : bounds.earliest}
              max={bounds.latest}
              onChange={(event) => {
                setFrom(event.target.value)
                clear('from')
              }}
              error={errors.from}
            />
            <Field
              id={`${ids}-to`}
              name="to"
              type="date"
              labelClassName={FIELD_LABEL}
              label={messages.plan_budget_to_label()}
              value={to}
              min={from || bounds.earliest}
              max={initial?.period.kind === 'dates' && initial.period.to > bounds.latest ? initial.period.to : bounds.latest}
              onChange={(event) => {
                setTo(event.target.value)
                clear('to')
              }}
              error={errors.to}
            />
          </div>
        )}
      </DialogBody>
      {deleting && remove ? (
        <DeleteFooter question={messages.plan_budget_delete_question()} busy={saving} onDelete={remove} onKeep={() => setDeleting(false)} />
      ) : (
        <DialogFooter>
          {remove && <DeleteButton onClick={() => setDeleting(true)} />}
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            {messages.common_cancel()}
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary px-5">
            {saving ? messages.common_saving() : initial ? messages.plan_budget_save() : messages.plan_budget_create()}
          </button>
        </DialogFooter>
      )}
    </form>
  )
}
