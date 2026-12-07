import { useId, useState } from 'react'

/** Who answers and what leaves the device; phones keep the second part behind "What's shared". */
export function Disclaimer() {
  const [open, setOpen] = useState(false)
  const moreId = useId()
  const shared = 'The figures it looks up leave this device to answer you; ORORA keeps no copy.'
  return (
    <div className="mr-auto min-w-0 text-xs leading-snug text-foreground-muted">
      <p className="hidden chat-wide:block">Answered by Claude, from Anthropic. {shared}</p>
      <p className="chat-wide:hidden">
        Answered by Claude, from Anthropic.{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpen((v) => !v)}
          className="inline-action font-medium text-accent-text hover:underline"
        >
          What’s shared
        </button>
      </p>
      <p id={moreId} hidden={!open} className="mt-1 chat-wide:hidden">
        {shared}
      </p>
    </div>
  )
}
