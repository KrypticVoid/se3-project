import { useId, useState } from 'react'
import { m } from '~/paraglide/messages.js'

/** Who answers and what leaves the device; phones keep the second part behind "What's shared". */
export function Disclaimer() {
  const [open, setOpen] = useState(false)
  const moreId = useId()
  const shared = m.ai_disclaimer_shared()
  return (
    <div className="mr-auto min-w-0 text-xs leading-snug text-foreground-muted">
      <p className="hidden chat-wide:block">{m.ai_disclaimer_who()} {shared}</p>
      <p className="chat-wide:hidden">
        {m.ai_disclaimer_who()}{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpen((v) => !v)}
          className="inline-action font-medium text-accent-text hover:underline"
        >
          {m.ai_disclaimer_more()}
        </button>
      </p>
      <p id={moreId} hidden={!open} className="mt-1 chat-wide:hidden">
        {shared}
      </p>
    </div>
  )
}
