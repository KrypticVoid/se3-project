import { lazy, Suspense } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogLoading } from '~/components/ui/DialogLoading'
import * as messages from '~/paraglide/messages.js'
import type { BudgetFormProps } from './BudgetForm'

// Downloaded when a budget is first added or changed, not with the page.
const BudgetForm = lazy(() => import('./BudgetForm').then((module) => ({ default: module.BudgetForm })))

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
        <Suspense fallback={<DialogLoading />}>
          <BudgetForm key={initial?.id ?? 'new'} initial={initial} dashboard={dashboard} onClose={onClose} onSave={onSave} onDelete={onDelete} onEditOther={onEditOther} />
        </Suspense>
      )}
    </Dialog>
  )
}
