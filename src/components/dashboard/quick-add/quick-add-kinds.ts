import type { IconName } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'
import type { QuickAddKind } from './quick-add-context'

// Apart from quick-add-flow.ts, so the overview's add tile doesn't bring the whole flow with it.

/** The four things the customer can add, in the order they're offered. */
type KindInfo = {
  readonly id: QuickAddKind
  readonly label: string
  readonly hint: string
  readonly icon: IconName
  /** The amount question for this kind. */
  readonly question: string
}

// Getters, so each read gives the words in the current language (the overview's add tile reads them too).
const kindInfoOf = (id: QuickAddKind, icon: IconName, label: () => string, hint: () => string, question: () => string): KindInfo => ({
  id,
  icon,
  get label() { return label() },
  get hint() { return hint() },
  get question() { return question() },
})

const SPENT = kindInfoOf('spent', 'shopping', messages.quick_add_kind_spent_label, messages.quick_add_kind_spent_hint, messages.quick_add_question_amount_spent)

export const QUICK_ADD_KINDS: readonly KindInfo[] = [
  SPENT,
  kindInfoOf('received', 'income', messages.quick_add_kind_received_label, messages.quick_add_kind_received_hint, messages.quick_add_question_amount_received),
  kindInfoOf('saved', 'savings', messages.quick_add_kind_saved_label, messages.quick_add_kind_saved_hint, messages.quick_add_question_amount_saved),
  kindInfoOf('debt', 'debt', messages.quick_add_kind_debt_label, messages.quick_add_kind_debt_hint, messages.quick_add_question_amount_debt),
]

export const kindInfo = (kind: QuickAddKind) => QUICK_ADD_KINDS.find((info) => info.id === kind) ?? SPENT
