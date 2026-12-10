import { Dialog } from '~/components/ui/Dialog'
import * as messages from '~/paraglide/messages.js'
import { SuggestForm, type SuggestFormProps } from './SuggestForm'

export function SuggestDialog({ open, dashboard, onClose, onAdd }: SuggestFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={messages.plan_suggest_title()}
      description={messages.plan_suggest_description()}
    >
      {open && <SuggestForm dashboard={dashboard} onClose={onClose} onAdd={onAdd} />}
    </Dialog>
  )
}
