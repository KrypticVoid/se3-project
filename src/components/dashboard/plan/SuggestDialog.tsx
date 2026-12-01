import { Dialog } from '~/components/ui/Dialog'
import { SuggestForm, type SuggestFormProps } from './SuggestForm'

export function SuggestDialog({ open, dashboard: d, onClose, onAdd }: SuggestFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Budget from my averages"
      description="What you usually spend a month, from the last three months. The biggest are ticked; change any amount or untick what you don’t want."
    >
      {open && <SuggestForm dashboard={d} onClose={onClose} onAdd={onAdd} />}
    </Dialog>
  )
}
