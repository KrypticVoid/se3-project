import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/ui/Icon'
import { useAskOrora } from '~/hooks/useAskOrora'
import { track } from '~/lib/analytics'
import type { Period } from '~/lib/spending/schema'

/** The way in on phones, where the page links live in the bottom bar: an icon in the masthead. */
export function AskIconLink() {
  const { enabled, preload } = useAskOrora()
  if (!enabled) return null
  return (
    <Link
      to="/dashboard/ask"
      search={(prev: { period?: Period }) => ({ period: prev.period })}
      onClick={() => track('ask_orora_opened', { from: 'nav' })}
      onPointerEnter={preload}
      onFocus={preload}
      aria-label="Ask ORORA about your money"
      className="btn btn-ghost size-10 rounded-full p-0 text-accent-text aria-[current=page]:bg-accent-bg lg:hidden"
    >
      <Icon name="sparkle" className="size-5" />
    </Link>
  )
}
