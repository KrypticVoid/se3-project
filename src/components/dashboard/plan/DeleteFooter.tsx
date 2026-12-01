import { DialogFooter } from '~/components/ui/DialogFooter'

/** Delete, asked twice: the first press turns the dialog's footer into the question. */
export function DeleteFooter({
  question,
  busy,
  onDelete,
  onKeep,
}: {
  question: string
  busy: boolean
  onDelete: () => void
  onKeep: () => void
}) {
  return (
    <DialogFooter>
      <p role="alert" className="mr-auto text-sm font-medium text-danger-text">
        {question}
      </p>
      <button type="button" onClick={onKeep} className="btn btn-ghost px-4" autoFocus>
        Keep
      </button>
      <button type="button" onClick={onDelete} disabled={busy} className="btn btn-danger px-4">
        {busy ? 'Deleting…' : 'Delete'}
      </button>
    </DialogFooter>
  )
}
