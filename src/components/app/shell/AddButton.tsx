import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Icon } from '~/components/ui/Icon'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import { usePreferences } from '~/hooks/usePreferences'
import * as messages from '~/paraglide/messages.js'

const ADD_KEY = 'N'

/** Add is an action, so it sits after the nav landmark rather than in it. */
export function AddButton() {
  const { openQuickAdd } = useQuickAdd()
  const { shortcuts } = usePreferences()
  return (
    <button
      type="button"
      onClick={() => openQuickAdd()}
      aria-keyshortcuts={shortcuts ? ADD_KEY : undefined}
      className={`nav-mark group cursor-pointer gap-2 pl-2 text-ink hover:bg-glass active:translate-y-px ${shortcuts ? 'pr-4 xl:pr-3' : 'pr-4'}`}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-accent-bg text-accent-text transition-colors group-hover:bg-accent-bg-strong">
        <Icon name="plus" className="size-4" />
      </span>
      {/* The key hint is for eyes only; aria-keyshortcuts carries it. */}
      <span>
        <ParaglideMessage message={messages.shell_add_button} markup={{ sr: ({ children }) => <span className="sr-only">{children}</span> }} />
      </span>
      {shortcuts && (
        <kbd className="key hidden text-foreground-muted xl:inline-flex" aria-hidden="true">
          {ADD_KEY}
        </kbd>
      )}
    </button>
  )
}
