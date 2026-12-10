import { FieldError } from '~/components/ui/FieldError'
import type { IconName } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { Segmented } from '~/components/ui/Segmented'
import type { CategoryTint } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { goalLeft } from '../goal-left'
import { Chip } from './Chip'
import { ChoiceRow } from './ChoiceRow'
import { DIRECTION_LABELS, goalsFor } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS } from './step-classes'
import type { StepProps } from './step-props'

const GOAL_CHIP: Record<'saved' | 'debt', { icon: IconName; tint: CategoryTint }> = {
  saved: { icon: 'savings', tint: 'mint' },
  debt: { icon: 'debt', tint: 'peach' },
}

export function GoalStep({
  draft,
  context,
  errors,
  update,
  ids,
  question,
  questionId,
  dashboard,
  onPick,
}: StepProps & { dashboard: Pick<Dashboard, 'goals'>; onPick: (goalId: string) => void }) {
  const kind: 'saved' | 'debt' = draft.kind === 'debt' ? 'debt' : 'saved'
  const goals = goalsFor(kind, context)
  if (goals.length === 0) {
    return (
      <>
        <Question id={questionId}>{question}</Question>
        <div className={`${ANSWERS} flex flex-col items-center gap-3 text-center`}>
          <Illustration name={kind === 'saved' ? 'jar' : 'card'} className="w-28 sm:w-32" />
          <p className="max-w-xs text-md leading-relaxed text-foreground-secondary">
            {kind === 'saved' ? messages.quick_add_goal_empty_saved() : messages.quick_add_goal_empty_debt()}
          </p>
        </div>
      </>
    )
  }
  const rows = new Map(dashboard.goals.map((goal) => [goal.goal.id, goal]))
  const chosen = goals.some((goal) => goal.id === draft.goalId) ? draft.goalId : null
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      <div className={ANSWERS}>
        <Segmented
          hideLabel
          label={kind === 'saved' ? messages.quick_add_direction_saved_label() : messages.quick_add_direction_debt_label()}
          value={draft.direction}
          onChange={(value) => update({ direction: value })}
          options={[
            { value: 'toward', label: DIRECTION_LABELS[kind].toward() },
            { value: 'away', label: DIRECTION_LABELS[kind].away() },
          ]}
        />
      </div>
      <div role="group" aria-labelledby={questionId} className="mt-3 flex flex-col gap-2">
        {goals.map((goal) => {
          const row = rows.get(goal.id)
          return (
            <ChoiceRow
              key={goal.id}
              pressed={chosen === goal.id}
              focus={chosen === goal.id}
              onClick={() => onPick(goal.id)}
              chip={<Chip {...GOAL_CHIP[kind]} />}
              title={goal.name}
              detail={row && goalLeft(row)}
            />
          )
        })}
      </div>
      <FieldError id={`${ids}-goal-error`} message={errors.goal} alert />
    </>
  )
}
