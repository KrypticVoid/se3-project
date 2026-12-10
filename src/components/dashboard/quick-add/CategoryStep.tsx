import { FieldError } from '~/components/ui/FieldError'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'
import { ChoiceRow } from './ChoiceRow'
import { categoryFor } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS, CHOICE_ROW } from './step-classes'
import { focusHere } from './step-focus'
import type { StepProps } from './step-props'

export function CategoryStep({
  draft,
  ctx,
  errors,
  ids,
  question,
  questionId,
  onPick,
}: StepProps & { onPick: (category: SpendingCategory) => void }) {
  const guess = categoryFor(draft, ctx)
  const likely = guess.suggestions.map((s) => s.category)
  const rest = SPENDING_CATEGORIES.filter((c) => !likely.includes(c))
  const chosen = guess.category
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      {guess.suggestions.length > 0 && (
        <div role="group" aria-labelledby={questionId} className={`${ANSWERS} flex flex-col gap-2`}>
          {guess.suggestions.map((s) => (
            <ChoiceRow
              key={s.category}
              pressed={chosen === s.category}
              focus={chosen === s.category}
              onClick={() => onPick(s.category)}
              chip={<CategoryIcon category={s.category} className="size-10" />}
              title={CATEGORY_LABELS[s.category]}
              detail={s.reason}
            />
          ))}
        </div>
      )}
      {likely.length > 0 && (
        <p id={`${ids}-others`} className="mt-5 text-sm text-foreground-secondary">
          {messages.quick_add_category_others_label()}
        </p>
      )}
      <div
        role="group"
        aria-labelledby={likely.length > 0 ? `${ids}-others` : questionId}
        className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${likely.length > 0 ? 'mt-2' : ANSWERS}`}
      >
        {rest.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={chosen === c}
            onClick={() => onPick(c)}
            title={CATEGORY_LABELS[c]}
            {...focusHere(chosen === c)}
            // A touch smaller than the likely ones above, so "Subscriptions" fits three across.
            className={`${CHOICE_ROW} min-h-11 gap-2 py-1.5 pr-2 pl-1.5 text-sm text-ink`}
          >
            <CategoryIcon category={c} className="size-7" />
            <span className="truncate">{CATEGORY_SHORT_LABELS[c]}</span>
          </button>
        ))}
      </div>
      <FieldError id={`${ids}-category-error`} message={errors.category} alert />
    </>
  )
}
