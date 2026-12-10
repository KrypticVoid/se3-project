import { Dialog } from '~/components/ui/Dialog'
import * as messages from '~/paraglide/messages.js'
import { BudgetForm, type BudgetFormProps } from './BudgetForm'

export function BudgetDialog({ open, initial, dashboard, onClose, onSave, onDelete, onEditOther }: BudgetFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? messages.plan_budget_dialog_edit_title() : messages.plan_budget_dialog_new_title()}
      description={messages.plan_budget_dialog_description()}
    >
      {/* Keyed, so switching to another budget starts its form afresh. */}
      {open && (
        <BudgetForm key={initial?.id ?? 'new'} initial={initial} dashboard={dashboard} onClose={onClose} onSave={onSave} onDelete={onDelete} onEditOther={onEditOther} />
      )}
    </Dialog>
  )
}
