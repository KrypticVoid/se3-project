import { Icon } from '~/components/ui/Icon'
import { useAskOrora } from '~/hooks/useAskOrora'
import * as messages from '~/paraglide/messages.js'

/** The way in on phones, where the page links live in the bottom bar: opens the small panel over the page. */
export function AskIconButton() {
  const { enabled, panelOpen, ask, closePanel, onAskPage, preload } = useAskOrora()
  if (!enabled || onAskPage) return null
  return (
    <button
      type="button"
      data-ask-opener
      onClick={() => (panelOpen ? closePanel() : ask(undefined, 'widget'))}
      onPointerEnter={preload}
      onFocus={preload}
      aria-expanded={panelOpen}
      aria-haspopup="dialog"
      aria-label={messages.ai_opener_label()}
      className="btn btn-ghost size-10 rounded-full p-0 text-accent-text aria-expanded:bg-accent-bg lg:hidden"
    >
      <Icon name="sparkle" className="size-5" />
    </button>
  )
}
