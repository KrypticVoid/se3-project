import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import Avatar from '~/components/auth/Avatar'
import { OroraMark } from '~/components/brand/OroraMark'
import { useAuth } from '~/hooks/useAuth'
import { Icon } from './Icon'
import ThemeToggle from './ThemeToggle'

const navLink =
  'min-h-10 items-center gap-2 rounded-control px-3 text-sm font-semibold text-foreground-secondary hover:bg-surface hover:text-ink aria-[current=page]:text-accent-text'

/**
 * Site-wide header, rendered once in the root layout.
 * The logo sizes itself in em, so changing the link's font size scales the
 * mark, the gap and the wordmark together.
 */
export default function Header() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const signedIn = auth.status === 'authenticated'

  async function handleSignOut() {
    await auth.logout()
    await navigate({ to: '/', replace: true })
  }

  return (
    <header className="z-30 h-14 border-b border-border-light bg-card sm:h-16">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-5 lg:px-6">
        <Link
          to={signedIn ? '/dashboard' : '/'}
          className="inline-flex items-center gap-[0.3em] rounded-control text-xl leading-none font-bold text-ink sm:text-2xl"
        >
          <OroraMark className="h-[1.15em] w-auto shrink-0" />
          <span>ORORA</span>
          <span className="sr-only"> Bank, home</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1">
          {signedIn && (
            <>
              <Link to="/dashboard" className={`${navLink} hidden sm:inline-flex`} activeOptions={{ includeSearch: false }}>
                <Icon name="chart" className="size-4" />
                Dashboard
              </Link>
              <Link to="/dashboard/profile" className={`${navLink} inline-flex`}>
                <Avatar name={auth.user.name} className="size-7 text-xs" />
                <span className="sr-only md:not-sr-only">{auth.user.name.split(' ')[0]}</span>
                <span className="sr-only">, your account</span>
              </Link>
            </>
          )}

          <ThemeToggle />

          {signedIn && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="btn btn-ghost size-10 p-0"
              aria-label="Sign out"
              title="Sign out"
            >
              <Icon name="logout" className="size-5" />
            </button>
          )}

          {/* On the landing page the sign-in form is already the main thing on screen. */}
          {auth.status === 'unauthenticated' && pathname !== '/' && (
            <Link to="/" className="btn btn-primary ml-1 px-4 py-2 text-sm">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
