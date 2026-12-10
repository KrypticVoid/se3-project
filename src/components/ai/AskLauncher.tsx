import { Icon } from '~/components/ui/Icon'
import { useAskOrora } from '~/hooks/useAskOrora'
import * as messages from '~/paraglide/messages.js'

/** Opens the small panel from the corner of any page on large screens; phones use the masthead icon. */
export function AskLauncher() {
  const { ask, preload } = useAskOrora()
  return (
    // Tucked into the corner, clear of the pages' own controls.
    <button
      type="button"
      data-ask-opener
      onClick={() => ask(undefined, 'widget')}
      onPointerEnter={preload}
      onFocus={preload}
      aria-haspopup="dialog"
      aria-label={messages.ai_opener_label()}
      title={messages.ai_launcher_tooltip()}
      className="absolute right-3 bottom-3 z-20 hidden size-11 items-center justify-center rounded-full border border-border-light bg-card text-accent-text shadow-[var(--shadow-pop)] transition-transform hover:-translate-y-px active:translate-y-0 lg:flex"
    >
      <Icon name="sparkle" className="size-5" />
    </button>
  )
}
