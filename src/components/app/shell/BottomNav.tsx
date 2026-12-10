import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/ui/Icon'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import * as messages from '~/paraglide/messages.js'
import { NAV_ITEMS, type NavItem } from './nav-items'

/** Phone navigation: four destinations with Add in the middle, where the thumb rests. */
export function BottomNav() {
  const { openQuickAdd } = useQuickAdd()
  const link =
    'group flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-foreground-muted aria-[current=page]:text-accent-text'
  const render = (item: NavItem) => (
    <Link key={item.to} to={item.to} activeOptions={{ exact: item.exact ?? false, includeSearch: false }} className={link}>
      <span className="flex h-7 w-14 items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-accent-bg">
        <Icon name={item.icon} className="size-5" />
      </span>
      {item.short()}
    </Link>
  )
  return (
    <nav
      aria-label={messages.shell_nav_main_label()}
      // The bar owns the bottom inset (the home indicator) and, in landscape, the side ones.
      className="safe-x flex shrink-0 items-stretch border-t border-border-light bg-card/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      {NAV_ITEMS.slice(0, 2).map(render)}
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={() => openQuickAdd()}
          className="btn btn-primary size-12 rounded-full p-0 shadow-[var(--shadow-pop)]"
          aria-label={messages.shell_add_button_label()}
        >
          <Icon name="plus" className="size-6" />
        </button>
      </div>
      {NAV_ITEMS.slice(2).map(render)}
    </nav>
  )
}
