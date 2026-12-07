import { useState } from 'react'
import { MONEY_TYPING_NOTE } from '~/components/ui/money-typing-note'
import { MoneyInput } from '~/components/ui/MoneyInput'
import { Question } from './Question'
import { ANSWERS } from './step-classes'
import { FOCUS_HERE } from './step-focus'
import type { StepProps } from './step-props'

export function AmountStep({ draft, errors, update, ids, question, questionId }: StepProps) {
  const id = `${ids}-amount`
  const [filtered, setFiltered] = useState(false)
  const message = errors.amount ?? (filtered ? MONEY_TYPING_NOTE : undefined)
  return (
    <>
      <Question id={questionId} htmlFor={id}>
        {question}
      </Question>
      <MoneyInput
        id={id}
        {...FOCUS_HERE}
        size="hero"
        className={ANSWERS}
        enterKeyHint="next"
        value={draft.amountText}
        onValueChange={(text) => {
          setFiltered(false)
          update({ amountText: text })
        }}
        onFiltered={() => setFiltered(true)}
        invalid={Boolean(errors.amount)}
        describedBy={message ? `${id}-note` : undefined}
      />
      {/* Polite: the note that a key was left out is read once, without interrupting the typing. */}
      <div aria-live="polite">
        {message && (
          <p id={`${id}-note`} className={`mt-2 text-sm ${errors.amount ? 'text-danger-text' : 'text-foreground-secondary'}`}>
            {message}
          </p>
        )}
      </div>
    </>
  )
}
