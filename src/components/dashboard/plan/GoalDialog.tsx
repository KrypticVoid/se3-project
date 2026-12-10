import { Dialog } from '~/components/ui/Dialog'
import * as messages from '~/paraglide/messages.js'
import { GoalForm, type GoalFormProps } from './GoalForm'

export function GoalDialog({ open, initial, kind, dashboard, onClose, onSave, onDelete }: GoalFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? messages.plan_goal_dialog_edit_title() : messages.plan_goal_dialog_new_title()}
      description={messages.plan_goal_dialog_description()}
    >
      {open && <GoalForm initial={initial} kind={kind} dashboard={dashboard} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Dialog>
  )
}
