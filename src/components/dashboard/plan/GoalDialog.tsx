import { Dialog } from '~/components/ui/Dialog'
import { GoalForm, type GoalFormProps } from './GoalForm'

export function GoalDialog({ open, initial, kind, dashboard: d, onClose, onSave, onDelete }: GoalFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit goal' : 'New goal'}
      description="Transactions you add move it automatically: savings fill it up, payments bring debt down."
    >
      {open && <GoalForm initial={initial} kind={kind} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Dialog>
  )
}
