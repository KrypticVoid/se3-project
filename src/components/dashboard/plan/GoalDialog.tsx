import { Dialog } from '~/components/ui/Dialog'
import { m } from '~/paraglide/messages.js'
import { GoalForm, type GoalFormProps } from './GoalForm'

export function GoalDialog({ open, initial, kind, dashboard: d, onClose, onSave, onDelete }: GoalFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? m.plan_goal_dialog_edit_title() : m.plan_goal_dialog_new_title()}
      description={m.plan_goal_dialog_description()}
    >
      {open && <GoalForm initial={initial} kind={kind} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Dialog>
  )
}
