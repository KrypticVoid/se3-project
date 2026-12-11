import { lazy, Suspense } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogLoading } from '~/components/ui/DialogLoading'
import * as messages from '~/paraglide/messages.js'
import type { GoalFormProps } from './GoalForm'

// Downloaded when a goal is first added or changed, not with the page.
const GoalForm = lazy(() => import('./GoalForm').then((module) => ({ default: module.GoalForm })))

export function GoalDialog({ open, initial, kind, dashboard, onClose, onSave, onDelete }: GoalFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? messages.plan_goal_dialog_edit_title() : messages.plan_goal_dialog_new_title()}
      description={messages.plan_goal_dialog_description()}
    >
      {open && (
        <Suspense fallback={<DialogLoading />}>
          <GoalForm initial={initial} kind={kind} dashboard={dashboard} onClose={onClose} onSave={onSave} onDelete={onDelete} />
        </Suspense>
      )}
    </Dialog>
  )
}
