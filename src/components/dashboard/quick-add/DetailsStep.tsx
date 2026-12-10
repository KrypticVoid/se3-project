import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { FieldError } from '~/components/ui/FieldError'
import { Icon } from '~/components/ui/Icon'
import { SelectField } from '~/components/ui/SelectField'
import * as messages from '~/paraglide/messages.js'
import { AccountField } from './AccountField'
import { DateField } from './DateField'
import { MAX_NOTE } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS, STEP_LABEL } from './step-classes'
import type { StepProps } from './step-props'

export function DetailsStep({
  draft,
  context,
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
          min={context.historyFrom}
          max={context.today}
          error={errors.date}
        />
        {(spent || received) && <AccountField draft={draft} context={context} update={update} ids={ids} error={errors.account} />}
        {spent && context.customBudgets.length > 0 && (
          <SelectField
            id={`${ids}-budget`}
            focusKey="budget"
            className=""
            label={messages.quick_add_budget_select_label()}
            value={draft.budgetId}
            onChange={(budgetId) => update({ budgetId })}
            options={[{ value: '', label: messages.quick_add_budget_select_none() }, ...context.customBudgets.map((budget) => ({ value: budget.id, label: budget.name }))]}
          />
        )}
        {received && context.savingsGoals.length > 0 && (
          <SelectField
            id={`${ids}-income-goal`}
            focusKey="income-goal"
            className=""
            label={messages.quick_add_income_goal_label()}
            value={draft.incomeGoalId}
            onChange={(incomeGoalId) => update({ incomeGoalId })}
            options={[{ value: '', label: messages.quick_add_income_goal_none() }, ...context.savingsGoals.map((goal) => ({ value: goal.id, label: goal.name }))]}
          />
        )}
        {noteOpen || draft.note ? (
          <div>
            <label htmlFor={`${ids}-note`} className={STEP_LABEL}>
              <ParaglideMessage
                message={messages.quick_add_note_label}
                markup={{ optional: ({ children }) => <span className="text-foreground-muted">{children}</span> }}
              />
            </label>
            <input
              id={`${ids}-note`}
              data-focus-key="note"
              maxLength={MAX_NOTE}
              enterKeyHint="next"
              autoComplete="off"
              placeholder={messages.quick_add_note_placeholder()}
              value={draft.note}
              onChange={(event) => update({ note: event.target.value })}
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
            {messages.quick_add_note_add()}
          </button>
        )}
      </div>
    </>
  )
}
