import type { FieldErrors, FlowContext, QuickAddDraft } from './quick-add-flow'

export type StepProps = {
  draft: QuickAddDraft
  context: FlowContext
  errors: FieldErrors
  /** Changes answers, clearing the errors of the fields touched. */
  update: (patch: Partial<QuickAddDraft>) => void
  /** Prefix for element ids. */
  ids: string
  question: string
  questionId: string
}
