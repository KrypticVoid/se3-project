import { FieldError } from '~/components/ui/FieldError'
import { Icon } from '~/components/ui/Icon'
import { SelectField } from '~/components/ui/SelectField'
import { AccountField } from './AccountField'
import { DateField } from './DateField'
import { MAX_NOTE } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS, STEP_LABEL } from './step-classes'
import type { StepProps } from './step-props'

export function DetailsStep({
  draft,
  ctx,
  errors,
  update,
  ids,
  question,
  questionId,
  noteOpen,
  onOpenNote,
}: StepProps & { noteOpen: boolean; onOpenNote: () => void }) {
  const spent = draft.kind === 'spent'
  const received = draft.kind === 'received'
  return (
    <>
      <Question id={questionId}>{question}</Question>
      <div className={`${ANSWERS} flex flex-col gap-5`}>
        <DateField
          id={`${ids}-date`}
          value={draft.date}
          onChange={(date) => update({ date })}
          min={ctx.historyFrom}
          max={ctx.today}
          error={errors.date}
        />
        {(spent || received) && <AccountField draft={draft} ctx={ctx} update={update} ids={ids} error={errors.account} />}
        {spent && ctx.customBudgets.length > 0 && (
          <SelectField
            id={`${ids}-budget`}
            focusKey="budget"
            className=""
            label="Also count it towards"
            value={draft.budgetId}
            onChange={(budgetId) => update({ budgetId })}
            options={[{ value: '', label: 'Just its category' }, ...ctx.customBudgets.map((b) => ({ value: b.id, label: b.name }))]}
          />
        )}
        {received && ctx.savingsGoals.length > 0 && (
          <SelectField
            id={`${ids}-income-goal`}
            focusKey="income-goal"
            className=""
            label="Put it towards a goal?"
            value={draft.incomeGoalId}
            onChange={(incomeGoalId) => update({ incomeGoalId })}
            options={[{ value: '', label: 'No, keep it in my account' }, ...ctx.savingsGoals.map((g) => ({ value: g.id, label: g.name }))]}
          />
        )}
        {noteOpen || draft.note ? (
          <div>
            <label htmlFor={`${ids}-note`} className={STEP_LABEL}>
              Note <span className="text-foreground-muted">(optional)</span>
            </label>
            <input
              id={`${ids}-note`}
              data-focus-key="note"
              maxLength={MAX_NOTE}
              enterKeyHint="next"
              autoComplete="off"
              placeholder="What it was for"
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note ? `${ids}-note-error` : undefined}
              className="field-input mt-1.5"
            />
            <FieldError id={`${ids}-note-error`} message={errors.note} />
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenNote}
            className="-my-2 inline-flex min-h-10 items-center gap-1.5 self-start rounded-control text-sm text-accent-text hover:underline"
          >
            <Icon name="pencil" className="size-4" />
            Add a note
          </button>
        )}
      </div>
    </>
  )
}
