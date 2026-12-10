import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

export function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn btn-ghost mr-auto px-3 text-danger-text hover:text-danger-text">
      <Icon name="trash" className="size-4" />
      {messages.common_delete()}
    </button>
  )
}
