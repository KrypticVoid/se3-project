import { Dialog } from '~/components/ui/Dialog'
import { BudgetForm, type BudgetFormProps } from './BudgetForm'

export function BudgetDialog({ open, initial, dashboard: d, onClose, onSave, onDelete, onEditOther }: BudgetFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Edit budget' : 'New budget'}
      description="Purchases in its category count automatically. You can also assign purchases to it when you add them."
    >
      {/* Keyed, so switching to another budget starts its form afresh. */}
      {open && (
        <BudgetForm key={initial?.id ?? 'new'} initial={initial} dashboard={d} onClose={onClose} onSave={onSave} onDelete={onDelete} onEditOther={onEditOther} />
      )}
    </Dialog>
  )
}
