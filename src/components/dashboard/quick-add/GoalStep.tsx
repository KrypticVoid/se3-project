import { FieldError } from '~/components/ui/FieldError'
import type { IconName } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { Segmented } from '~/components/ui/Segmented'
import type { CategoryTint } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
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
  ctx,
  errors,
  update,
  ids,
  question,
  questionId,
  dashboard,
  onPick,
}: StepProps & { dashboard: Pick<Dashboard, 'goals'>; onPick: (goalId: string) => void }) {
  const kind: 'saved' | 'debt' = draft.kind === 'debt' ? 'debt' : 'saved'
  const goals = goalsFor(kind, ctx)
  if (goals.length === 0) {
    return (
      <>
        <Question id={questionId}>{question}</Question>
        <div className={`${ANSWERS} flex flex-col items-center gap-3 text-center`}>
          <Illustration name={kind === 'saved' ? 'jar' : 'card'} className="w-28 sm:w-32" />
          <p className="max-w-xs text-md leading-relaxed text-foreground-secondary">
            {kind === 'saved'
              ? 'You don’t have a savings goal yet. Make one, and you can put money towards it from here.'
              : 'You aren’t tracking a debt yet. Add one, and you can note payments against it from here.'}
          </p>
        </div>
      </>
    )
  }
  const rows = new Map(dashboard.goals.map((g) => [g.goal.id, g]))
  const chosen = goals.some((g) => g.id === draft.goalId) ? draft.goalId : null
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      <div className={ANSWERS}>
        <Segmented
          hideLabel
          label={kind === 'saved' ? 'Into or out of savings' : 'Paid off or borrowed'}
          value={draft.direction}
          onChange={(value) => update({ direction: value })}
          options={[
            { value: 'toward', label: DIRECTION_LABELS[kind].toward },
            { value: 'away', label: DIRECTION_LABELS[kind].away },
          ]}
        />
      </div>
      <div role="group" aria-labelledby={questionId} className="mt-3 flex flex-col gap-2">
        {goals.map((g) => {
          const row = rows.get(g.id)
          return (
            <ChoiceRow
              key={g.id}
              pressed={chosen === g.id}
              focus={chosen === g.id}
              onClick={() => onPick(g.id)}
              chip={<Chip {...GOAL_CHIP[kind]} />}
              title={g.name}
              detail={row && goalLeft(row)}
            />
          )
        })}
      </div>
      <FieldError id={`${ids}-goal-error`} message={errors.goal} alert />
    </>
  )
}
