import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Fragment } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import {
  buildLink,
  buildTransaction,
  effectsOf,
  linkEffects,
  noEffectLine,
  reviewSummary,
  type EffectTone,
  type ReviewAnswer,
  type ReviewPart,
  type StepId,
} from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS } from './step-classes'
import type { StepProps } from './step-props'

const EFFECT_TONE_TEXT: Record<EffectTone, string> = {
  good: 'text-success-text',
  warn: 'text-warning-text',
  bad: 'text-danger-text',
  neutral: 'text-ink',
}

const ANSWER_NAMES: Record<ReviewAnswer, () => string> = {
  type: messages.quick_add_review_answer_type,
  amount: messages.quick_add_review_answer_amount,
  where: messages.quick_add_review_answer_where,
  payer: messages.quick_add_review_answer_payer,
  category: messages.quick_add_review_answer_category,
  budget: messages.quick_add_review_answer_budget,
  account: messages.quick_add_review_answer_account,
  date: messages.quick_add_review_answer_date,
  transaction: messages.quick_add_review_answer_transaction,
  goal: messages.quick_add_review_answer_goal,
  debt: messages.quick_add_review_answer_debt,
}

/** The answers read back as quiet underlined words that open their step again. */
const ANSWER =
  'rounded-sm text-ink underline decoration-border-control decoration-dotted decoration-[1.5px] underline-offset-[6px] transition-colors hover:text-accent-text hover:decoration-accent'
const DETAIL =
  'rounded-sm underline decoration-border-control decoration-dotted decoration-[1.5px] underline-offset-4 transition-colors hover:text-accent-text hover:decoration-accent'

export function ReviewStep({
  draft,
  context,
  question,
  questionId,
  dashboard,
  onEdit,
}: Pick<StepProps, 'draft' | 'context' | 'question' | 'questionId'> & {
  dashboard: Pick<Dashboard, 'budgets' | 'goals'>
  onEdit: (step: StepId, focus?: string) => void
}) {
  const link = buildLink(draft, context)
  const transaction = link ? null : buildTransaction(draft, context)
  const linked = link ? linkEffects(link, dashboard) : null
  const effects = linked ? linked.effects : transaction ? effectsOf(transaction, dashboard) : []
  const note = draft.note.trim()
  const { headline, details } = reviewSummary(draft, context)
  // An answer opens its step again; the rest is plain text.
  const show = ({ step, ...part }: ReviewPart, className: string) =>
    step ? (
      <button
        type="button"
        onClick={() => onEdit(step, part.focus)}
        aria-label={part.what && messages.quick_add_review_change({ what: ANSWER_NAMES[part.what](), answer: part.text })}
        className={className}
      >
        {part.text}
      </button>
    ) : (
      part.text
    )
  return (
    <>
      <Question id={questionId}>{question}</Question>
      <p className={`${ANSWERS} text-xl leading-[1.9] text-foreground-secondary sm:text-[1.3125rem]`}>
        {headline.map((part, i) => (
          <Fragment key={i}>{show(part, ANSWER)}</Fragment>
        ))}
      </p>
      {details.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-md text-foreground-secondary">
          {details.map((part, i) => (
            <Fragment key={i}>
              {i > 0 && <span aria-hidden="true">·</span>}
              {show(part, DETAIL)}
            </Fragment>
          ))}
        </p>
      )}
      {/* A linked transaction keeps its own note; a new one can have one. */}
      {!link && (
        <div className="mt-2">
          {note ? (
            <button
              type="button"
              onClick={() => onEdit('details', 'note')}
              aria-label={messages.quick_add_review_change_note({ note })}
              className={`${ANSWER} text-left text-md text-foreground-secondary`}
            >
              {messages.quick_add_review_note({ note })}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onEdit('details', 'note')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-control text-sm text-foreground-muted transition-colors hover:text-accent-text"
            >
              <Icon name="pencil" className="size-4" />
              {messages.quick_add_note_add()}
            </button>
          )}
        </div>
      )}
      {(transaction || link) && (
        <div className="mt-5 text-md leading-relaxed text-foreground-secondary sm:mt-6">
          {effects.length === 0 && transaction ? (
            <p>{noEffectLine(transaction)}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {effects.slice(0, 2).map((effect) => (
                <li key={effect.key}>
                  <ParaglideMessage
                    message={messages.quick_add_effect_change}
                    inputs={{ label: effect.label, from: effect.from, to: effect.to }}
                    markup={{
                      before: ({ children }) => <span className="num">{children}</span>,
                      after: ({ children }) => <span className={`num ${EFFECT_TONE_TEXT[effect.tone]}`}>{children}</span>,
                    }}
                  />
                </li>
              ))}
              {effects.length > 2 && <li className="text-foreground-muted">{messages.quick_add_effect_more({ count: effects.length - 2 })}</li>}
              {linked?.spending && <li>{linked.spending}</li>}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
