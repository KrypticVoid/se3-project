import { Link } from '@tanstack/react-router'
import { AiModeMenuRow } from '~/components/ai/AiModeMenuRow'
import { AskIconButton } from '~/components/ai/AskIconButton'
import { AskNavLink } from '~/components/ai/AskNavLink'
import { AccountMenu } from '~/components/app/AccountMenu'
import { FRAME } from '~/components/app/frame'
import { OroraLogo } from '~/components/brand/OroraLogo'
import { Icon } from '~/components/ui/Icon'
import { ThemeToggle } from '~/components/ui/ThemeToggle'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import { AddButton } from './AddButton'
import { DarkModeMenuRow } from './DarkModeMenuRow'
import { NAV_ITEMS } from './nav-items'

export function Masthead({ user }: { user: User }) {
  return (
    // Installed, the app reaches under the status bar (viewport-fit=cover): the masthead starts below it.
    <header className="shrink-0 pt-[env(safe-area-inset-top)]">
      <div
        className={`${FRAME} safe-x grid h-14 grid-cols-[1fr_auto] items-center gap-4 [--safe-x:1.25rem] sm:[--safe-x:1.75rem] lg:h-[4.5rem] lg:grid-cols-[1fr_auto_1fr] lg:[--safe-x:2.5rem] lg:short:h-16`}
      >
        <Link
          to="/dashboard"
          className="flex min-h-11 items-center justify-self-start rounded-control text-lg leading-none lg:text-xl"
        >
          <OroraLogo className="h-[1.25em] w-auto shrink-0" />
        </Link>

        <div className="hidden items-center lg:flex">
          <nav aria-label={messages.shell_nav_main_label()}>
            {/* Below 1280px the links sit closer, so Add still has room at 1024px. */}
            <ul className="flex items-center gap-1 max-xl:[&_.nav-mark]:px-3">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} activeOptions={{ exact: item.exact ?? false, includeSearch: false }} className="nav-mark">
                    {item.label()}
                  </Link>
                </li>
              ))}
              <AskNavLink />
            </ul>
          </nav>
          <span aria-hidden="true" className="mx-2 h-5 w-px bg-border" />
          <AddButton />
        </div>

        <div className="flex items-center gap-1 justify-self-end sm:gap-2">
          <AskIconButton />
          {/* Phones keep the theme in the account menu instead. */}
          <div className="hidden lg:flex">
            <ThemeToggle />
          </div>
          <AccountMenu user={user}>
            {(close) => (
              <>
                <Link to="/dashboard/profile" className="menu-item" onClick={close}>
                  <Icon name="user" className="size-4.5 text-foreground-muted" />
                  {messages.shell_menu_profile_link()}
                </Link>
                <AiModeMenuRow />
                <DarkModeMenuRow />
              </>
            )}
          </AccountMenu>
        </div>
      </div>
    </header>
  )
}
