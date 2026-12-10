import { useId, useState, type FormEvent } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Field } from '~/components/ui/Field'
import { FieldError } from '~/components/ui/FieldError'
import { FormAlert } from '~/components/ui/FormAlert'
import { MoneyField } from '~/components/ui/MoneyField'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { track } from '~/lib/analytics'
import { addDays, addMonths, dateInputUnfinished, endOfMonth, formatMonthShort, monthKey, todayIso } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import type { Dashboard } from '~/lib/spending/insights'
import { latestGoalDate, newId } from '~/lib/spending/plan-rules'
import type { Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { DeleteButton } from './DeleteButton'
import { DeleteFooter } from './DeleteFooter'
import { focusFirstInvalid } from './focus-first-invalid'
import { FIELD_LABEL } from './plan-classes'
import { checkGoal, NAME_MAX, removerFor, tidyRate, toRands, type GoalErrors } from './plan-forms'

export type GoalFormProps = {
  initial?: Goal
  kind?: 'save' | 'debt'
  dashboard: Dashboard
  onClose: () => void
  onSave: (goal: Goal) => Promise<void>
  /** Offered when editing. */
  onDelete?: (goal: Goal) => Promise<void>
}

export function GoalForm({ initial, kind: initialKind, dashboard, onClose, onSave, onDelete }: GoalFormProps) {
  const ids = useId()
  const today = todayIso()
  const [kind, setKind] = useState<'save' | 'debt'>(initial?.kind ?? initialKind ?? 'save')
  const [name, setName] = useState(initial?.name ?? '')
  const [target, setTarget] = useState(initial ? toRands(initial.target) : '')
  const [start, setStart] = useState(initial?.startAmount ? toRands(initial.startAmount) : '')
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [accountId, setAccountId] = useState(initial?.accountId ?? '')
  const [rate, setRate] = useState(initial?.interestRate !== undefined ? String(initial.interestRate) : '')
  const [repayment, setRepayment] = useState(initial?.repayment ? toRands(initial.repayment) : '')
  const [errors, setErrors] = useState<GoalErrors>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const remove = removerFor(initial, onDelete, onClose, setSaving, setFormError)
  const creditAccounts = dashboard.accounts.filter((account) => account.kind === 'credit')
  // With no card left to pick, a link to one that has gone is dropped: there's nothing to choose instead.
  const linkTo = creditAccounts.length ? accountId : ''
  const clear = (field: keyof GoalErrors) => setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const checked = checkGoal(
      { kind, name, target, start, dueDate, accountId: linkTo, rate, repayment },
      {
        today,
        otherNames: dashboard.goals.filter((goal) => goal.goal.id !== initial?.id).map((goal) => goal.goal.name),
        accountIds: creditAccounts.map((account) => account.id),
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
        ...(kind === 'debt' && checked.rate !== undefined && { interestRate: checked.rate }),
        ...(kind === 'debt' && checked.repayment !== undefined && { repayment: checked.repayment }),
        createdAt: initial?.createdAt ?? today,
      })
      track('goal_saved', { operation: initial ? 'updated' : 'created', goal_type: kind, has_due_date: Boolean(dueDate) })
      onClose()
    } catch (error) {
      setFormError(errorText(error, messages.plan_form_save_failed()))
    } finally {
      setSaving(false)
    }
  }

  const months = (monthCount: number) => endOfMonth(addMonths(today, monthCount))

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />
        <Segmented
          label={messages.plan_goal_kind_label()}
          value={kind}
          onChange={(next) => setKind(next)}
          options={[
            // Short enough to sit whole beside its partner on a phone.
            { value: 'save', label: messages.plan_goal_kind_save() },
            { value: 'debt', label: messages.plan_goal_kind_debt() },
          ]}
        />
        <Field
          id={`${ids}-name`}
          data-autofocus
          className="mt-3"
          labelClassName={FIELD_LABEL}
          label={messages.plan_form_name_label()}
          placeholder={kind === 'save' ? messages.plan_goal_name_placeholder_save() : messages.plan_goal_name_placeholder_debt()}
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          onChange={(event) => {
            setName(event.target.value)
            clear('name')
          }}
          error={errors.name}
        />
        <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
          <MoneyField
            id={`${ids}-target`}
            labelClassName={FIELD_LABEL}
            label={kind === 'save' ? messages.plan_goal_target_label_save() : messages.plan_goal_target_label_debt()}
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
              labelClassName={FIELD_LABEL}
              label={
                <>
                  {messages.plan_goal_start_label()} <span className="font-normal text-foreground-muted">{messages.plan_form_optional()}</span>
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
          {kind === 'debt' && (
            <Field
              id={`${ids}-rate`}
              labelClassName={FIELD_LABEL}
              label={
                <>
                  {messages.plan_goal_rate_label()} <span className="font-normal text-foreground-muted">{messages.plan_form_optional()}</span>
                </>
              }
              inputMode="decimal"
              autoComplete="off"
              placeholder={messages.plan_goal_rate_placeholder()}
              hint={messages.plan_goal_rate_hint()}
              value={rate}
              onChange={(event) => {
                setRate(tidyRate(event.target.value))
                clear('rate')
              }}
              error={errors.rate}
            />
          )}
        </div>
        {kind === 'debt' && (
          <MoneyField
            id={`${ids}-repayment`}
            className="mt-3"
            labelClassName={FIELD_LABEL}
            label={
              <>
                {messages.plan_goal_repayment_label()} <span className="font-normal text-foreground-muted">{messages.plan_form_optional()}</span>
              </>
            }
            hint={messages.plan_goal_repayment_hint()}
            value={repayment}
            onValueChange={(text, _cents, how) => {
              setRepayment(text)
              if (how === 'edited') clear('repayment')
            }}
            error={errors.repayment}
          />
        )}
        <div className="mt-3">
          <label htmlFor={`${ids}-due`} className={FIELD_LABEL}>
            {kind === 'save' ? messages.plan_goal_due_label_save() : messages.plan_goal_due_label_debt()}{' '}
            <span className="font-normal text-foreground-muted">{messages.plan_form_optional()}</span>
          </label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {[3, 6, 12].map((monthCount) => (
              <button
                key={monthCount}
                type="button"
                aria-pressed={dueDate === months(monthCount)}
                onClick={() => {
                  setDueDate(months(monthCount))
                  clear('due')
                }}
                className="btn btn-secondary min-h-10 px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
              >
                {messages.plan_goal_due_chip({ month: formatMonthShort(monthKey(months(monthCount))), count: monthCount })}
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
              onChange={(event) => {
                setDueDate(event.target.value)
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
            label={messages.plan_goal_account_label()}
            value={accountId}
            onChange={(value) => {
              setAccountId(value)
              clear('account')
            }}
            options={[
              { value: '', label: messages.plan_goal_account_none() },
              ...creditAccounts.map((account) => ({ value: account.id, label: `${account.name} ·· ${account.mask}` })),
            ]}
            error={errors.account}
          />
        )}
      </DialogBody>
      {deleting && remove ? (
        <DeleteFooter question={messages.plan_goal_delete_question()} busy={saving} onDelete={remove} onKeep={() => setDeleting(false)} />
      ) : (
        <DialogFooter>
          {remove && <DeleteButton onClick={() => setDeleting(true)} />}
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            {messages.common_cancel()}
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary px-5">
            {saving ? messages.common_saving() : initial ? messages.plan_goal_save() : messages.plan_goal_create()}
          </button>
        </DialogFooter>
      )}
    </form>
  )
}
