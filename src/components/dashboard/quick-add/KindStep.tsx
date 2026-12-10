import { ParaglideMessage } from '@inlang/paraglide-js-react'
import type { CategoryTint } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'
import { Chip } from './Chip'
import { ChoiceRow } from './ChoiceRow'
import type { QuickAddKind } from './quick-add-context'
import { QUICK_ADD_KINDS } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS } from './step-classes'
import type { StepProps } from './step-props'

const KIND_TINT: Record<QuickAddKind, CategoryTint> = { spent: 'periwinkle', received: 'pistachio', saved: 'mint', debt: 'peach' }

export function KindStep({
  draft,
  chosen,
  question,
  questionId,
  tip,
  onPick,
}: Pick<StepProps, 'draft' | 'question' | 'questionId'> & {
  /** The kind already answered (going back, or an entry point's); null on a fresh start. */
  chosen: QuickAddKind | null
  /** Offer the N shortcut (opened some other way, with shortcuts on). */
  tip: boolean
  onPick: (kind: QuickAddKind) => void
}) {
  return (
    <>
      <Question id={questionId}>{question}</Question>
      {/* Buttons rather than radios: arrow keys on radios would choose, and choosing moves on. */}
      <div role="group" aria-labelledby={questionId} className={`${ANSWERS} grid gap-2.5 sm:grid-cols-2`}>
        {QUICK_ADD_KINDS.map((k) => (
          <ChoiceRow
            key={k.id}
            roomy
            pressed={chosen === k.id}
            // Focus starts on the kind in the draft (Spent on a fresh start), so N then Enter starts a spend.
            focus={draft.kind === k.id}
            onClick={() => onPick(k.id)}
            chip={<Chip icon={k.icon} tint={KIND_TINT[k.id]} />}
            title={k.label}
            detail={k.hint}
          />
        ))}
      </div>
      {tip && (
        <p className="mt-5 hidden text-xs text-foreground-muted pointer-fine:sm:block">
          <ParaglideMessage
            message={messages.quick_add_kind_tip}
            inputs={{ key: 'N' }}
            markup={{ kbd: ({ children }) => <kbd className="key">{children}</kbd> }}
          />
        </p>
      )}
    </>
  )
}
