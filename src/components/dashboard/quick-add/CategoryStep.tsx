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
  context,
  errors,
  ids,
  question,
  questionId,
  onPick,
}: StepProps & { onPick: (category: SpendingCategory) => void }) {
  const guess = categoryFor(draft, context)
  const likely = guess.suggestions.map((suggestion) => suggestion.category)
  const rest = SPENDING_CATEGORIES.filter((category) => !likely.includes(category))
  const chosen = guess.category
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      {guess.suggestions.length > 0 && (
        <div role="group" aria-labelledby={questionId} className={`${ANSWERS} flex flex-col gap-2`}>
          {guess.suggestions.map((suggestion) => (
            <ChoiceRow
              key={suggestion.category}
              pressed={chosen === suggestion.category}
              focus={chosen === suggestion.category}
              onClick={() => onPick(suggestion.category)}
              chip={<CategoryIcon category={suggestion.category} className="size-10" />}
              title={CATEGORY_LABELS[suggestion.category]}
              detail={suggestion.reason}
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
        {rest.map((category) => (
          <button
            key={category}
            type="button"
            aria-pressed={chosen === category}
            onClick={() => onPick(category)}
            title={CATEGORY_LABELS[category]}
            {...focusHere(chosen === category)}
            // A touch smaller than the likely ones above, so "Subscriptions" fits three across.
            className={`${CHOICE_ROW} min-h-11 gap-2 py-1.5 pr-2 pl-1.5 text-sm text-ink`}
          >
            <CategoryIcon category={category} className="size-7" />
            <span className="truncate">{CATEGORY_SHORT_LABELS[category]}</span>
          </button>
        ))}
      </div>
      <FieldError id={`${ids}-category-error`} message={errors.category} alert />
    </>
  )
}
