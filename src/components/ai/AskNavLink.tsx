import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/ui/Icon'
import { useAskOrora } from '~/hooks/useAskOrora'
import { track } from '~/lib/analytics'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** Ask ORORA in the main navigation, as a list item after the pages. */
export function AskNavLink() {
  const { enabled, preload } = useAskOrora()
  if (!enabled) return null
  return (
    <li>
      <Link
        to="/dashboard/ask"
        search={(previous: { period?: Period }) => ({ period: previous.period })}
        onClick={() => track('ask_orora_opened', { from: 'nav' })}
        onPointerEnter={preload}
        onFocus={preload}
        className="nav-mark gap-1.5"
      >
        <Icon name="sparkle" className="size-4 text-accent-text" />
        <ParaglideMessage message={messages.ai_nav_link} markup={{ sr: ({ children }) => <span className="sr-only">{children}</span> }} />
      </Link>
    </li>
  )
}
