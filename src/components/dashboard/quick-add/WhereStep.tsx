import { CategoryIcon } from '~/components/ui/CategoryIcon'
import * as messages from '~/paraglide/messages.js'
import { MerchantField } from './MerchantField'
import { categoryFor, pickFromHistory, typeMerchant } from './quick-add-flow'
import { Question } from './Question'
import type { StepProps } from './step-props'

export function WhereStep({ draft, context, errors, update, ids, question, questionId }: StepProps) {
  const id = `${ids}-merchant`
  const spent = draft.kind === 'spent'
  const guess = categoryFor(draft, context)
  return (
    <>
      <Question id={questionId} htmlFor={id}>
        {question}
      </Question>
      <MerchantField
        id={id}
        placeholder={spent ? messages.quick_add_where_placeholder_spent() : messages.quick_add_where_placeholder_received()}
        value={draft.merchant}
        onChange={(value) => update(typeMerchant(value, draft))}
        merchants={spent ? context.merchantIndex : []}
        onPick={(hint) => update(pickFromHistory(hint, draft))}
        error={errors.merchant}
      />
      {spent && (
        // Says, as they type, whether ORORA will file it (and skip the category question).
        <p aria-live="polite" className="mt-4 flex min-h-8 items-center gap-2.5 text-md text-foreground-secondary">
          {guess.confident && guess.category ? (
            <>
              <CategoryIcon category={guess.category} className="size-8" />
              <span className="min-w-0">{guess.reason}</span>
            </>
          ) : draft.merchant.trim().length >= 2 ? (
            <span className="text-foreground-muted">{messages.quick_add_where_category_next()}</span>
          ) : null}
        </p>
      )}
    </>
  )
}
