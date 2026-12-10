import { Dialog } from '~/components/ui/Dialog'
import { m } from '~/paraglide/messages.js'
import { SuggestForm, type SuggestFormProps } from './SuggestForm'

export function SuggestDialog({ open, dashboard: d, onClose, onAdd }: SuggestFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={m.plan_suggest_title()}
      description={m.plan_suggest_description()}
    >
      {open && <SuggestForm dashboard={d} onClose={onClose} onAdd={onAdd} />}
    </Dialog>
  )
}
