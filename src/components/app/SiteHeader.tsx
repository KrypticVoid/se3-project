import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { Avatar } from '~/components/auth/Avatar'
import { OroraLogo } from '~/components/brand/OroraLogo'
import { Icon } from '~/components/ui/Icon'
import { ThemeToggle } from '~/components/ui/ThemeToggle'
import { useAuth } from '~/hooks/useAuth'
import * as messages from '~/paraglide/messages.js'

const NAV_LINK =
  'min-h-10 items-center gap-2 rounded-control px-3 text-sm font-semibold text-foreground-secondary hover:bg-surface hover:text-ink aria-[current=page]:text-accent-text'

export function SiteHeader() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const signedIn = auth.status === 'authenticated'

  async function handleSignOut() {
    await auth.logout()
    await navigate({ to: '/', replace: true })
  }

  return (
    <header className="z-30 h-14 sm:h-16">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-5 lg:px-6">
        {/* The logo sizes itself in em, so the font size sets its height. */}
        <Link to={signedIn ? '/dashboard' : '/'} className="inline-flex items-center rounded-control text-xl leading-none sm:text-2xl">
          <OroraLogo className="h-[1.25em] w-auto shrink-0" />
          <span className="sr-only"> {messages.shell_header_logo_link_hint()}</span>
        </Link>

        <nav aria-label={messages.shell_header_nav_label()} className="flex items-center gap-1">
          {signedIn && (
            <>
              <Link to="/dashboard" className={`${NAV_LINK} hidden sm:inline-flex`} activeOptions={{ includeSearch: false }}>
                <Icon name="chart" className="size-4" />
                {messages.shell_header_dashboard_link()}
              </Link>
              <Link to="/dashboard/profile" className={`${NAV_LINK} inline-flex`}>
                <Avatar name={auth.user.name} className="size-7 text-xs" />
                <ParaglideMessage
                  message={messages.shell_header_profile_link}
                  inputs={{ firstName: auth.user.name.split(' ')[0] ?? auth.user.name }}
                  markup={{
                    name: ({ children }) => <span className="sr-only md:not-sr-only">{children}</span>,
                    hint: ({ children }) => <span className="sr-only">{children}</span>,
                  }}
                />
              </Link>
            </>
          )}

          <ThemeToggle />

          {signedIn && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="btn btn-ghost size-10 p-0"
              aria-label={messages.common_sign_out()}
              title={messages.common_sign_out()}
            >
              <Icon name="logout" className="size-5" />
            </button>
          )}

          {/* On the landing page the sign-in form is already the main thing on screen. */}
          {auth.status === 'unauthenticated' && pathname !== '/' && (
            <Link to="/" className="btn btn-primary ml-1 px-4 py-2 text-sm">
              {messages.shell_header_sign_in()}
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
