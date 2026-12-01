import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Avatar from '~/components/auth/Avatar'
import { SiteFooter } from '~/components/app/SiteFooter'
import { AiModeMenuRow } from '~/components/ai/AiModeMenuRow'
import { AskIconLink, AskNavLink } from '~/components/ai/AskOrora'
import { OroraMark } from '~/components/brand/OroraMark'
import { useQuickAdd } from '~/components/dashboard/QuickAdd'
import { Icon, type IconName } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import ThemeToggle from '~/components/ui/ThemeToggle'
import { useAuth } from '~/hooks/useAuth'
import type { User } from '~/lib/auth'
import { usePreferences } from '~/lib/preferences'
import { setTheme, themeStore } from '~/lib/theme'

type NavItem = { to: string; label: string; short: string; icon: IconName; exact?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Overview', short: 'Home', icon: 'chart', exact: true },
  { to: '/dashboard/transactions', label: 'Transactions', short: 'Activity', icon: 'table' },
  { to: '/dashboard/budgets', label: 'Budgets & goals', short: 'Plan', icon: 'wallet' },
  { to: '/dashboard/accounts', label: 'Accounts', short: 'Accounts', icon: 'bank' },
]

/** Width of the masthead, the page title and the page itself, so they line up on wide screens. */
export const FRAME = 'mx-auto w-full max-w-[1500px]'

/**
 * The signed-in app frame: a light masthead (logo; page links and Add on one
 * centred line; theme and account) under a faint aurora, with each page below
 * it on the same open surface. Phones swap the page links for a bottom bar
 * with Add in the middle.
 */
export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  return (
    // overflow-clip (not hidden): clipped areas can't be scrolled by focus or script either.
    <div className="aurora flex h-dvh flex-col overflow-clip">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Masthead user={user} />
      {/* safe-x: clear of the notch in landscape (viewport-fit=cover); nothing in portrait. */}
      <main id="main" tabIndex={-1} className="safe-x relative flex min-h-0 flex-1 flex-col overflow-clip outline-none">
        {children}
      </main>
      {/* Large screens with height to spare; phones have the bottom bar there instead. */}
      <SiteFooter signedIn className="hidden lg:tall:block" />
      <BottomNav />
    </div>
  )
}

function Masthead({ user }: { user: User }) {
  return (
    // The installed app reaches under the status bar (viewport-fit=cover): the masthead starts below it,
    // and its sides keep clear of the notch in landscape (safe-x, with the usual gutter as the minimum).
    <header className="shrink-0 pt-[env(safe-area-inset-top)]">
      <div
        className={`${FRAME} safe-x grid h-14 grid-cols-[1fr_auto] items-center gap-4 [--safe-x:1.25rem] sm:[--safe-x:1.75rem] lg:h-[4.5rem] lg:grid-cols-[1fr_auto_1fr] lg:[--safe-x:2.5rem] lg:short:h-16`}
      >
        <Link
          to="/dashboard"
          className="flex min-h-11 items-center gap-2 justify-self-start rounded-control text-lg leading-none font-semibold tracking-tight text-ink lg:text-xl"
        >
          <OroraMark className="h-[1.15em] w-auto shrink-0" />
          ORORA
        </Link>

        {/* One quiet line in the middle: where to go, a hairline, then the one thing to do. */}
        <div className="hidden items-center lg:flex">
          <nav aria-label="Main">
            {/* Below 1280px the links sit a little closer, so Add still has room to breathe at 1024px. */}
            <ul className="flex items-center gap-1 max-xl:[&_.nav-mark]:px-3">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} activeOptions={{ exact: item.exact ?? false, includeSearch: false }} className="nav-mark">
                    {item.label}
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
          <AskIconLink />
          {/* Phones keep the masthead to Ask and the account; the theme lives in the account menu there. */}
          <div className="hidden lg:flex">
            <ThemeToggle />
          </div>
          <AccountMenu user={user} />
        </div>
      </div>
    </header>
  )
}

/**
 * Add, at the end of the masthead's line: set like the page links (same type,
 * 40px pill), with the phone bar's round plus as a soft indigo disc and the N
 * key hint where there's room. An action, so it sits after the nav landmark,
 * not in it. Hover frosts it like the avatar; the disc deepens a step.
 */
function AddButton() {
  const { openQuickAdd } = useQuickAdd()
  const { shortcuts } = usePreferences()
  return (
    <button
      type="button"
      onClick={() => openQuickAdd()}
      aria-keyshortcuts={shortcuts ? 'N' : undefined}
      className={`nav-mark group cursor-pointer gap-2 pl-2 text-ink hover:bg-glass active:translate-y-px ${shortcuts ? 'pr-4 xl:pr-3' : 'pr-4'}`}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-accent-bg text-accent-text transition-colors group-hover:bg-accent-bg-strong">
        <Icon name="plus" className="size-4" />
      </span>
      {/* Named "Add a transaction" for screen readers; the key hint is for eyes only (aria-keyshortcuts carries it). */}
      <span>
        Add<span className="sr-only"> a transaction</span>
      </span>
      {shortcuts && (
        <kbd className="key hidden text-foreground-muted xl:inline-flex" aria-hidden="true">
          N
        </kbd>
      )}
    </button>
  )
}

/** Avatar button with the profile link and sign out. A disclosure, so links and buttons keep their usual keys. */
function AccountMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const auth = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // Close on navigation.
  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Node
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  }, [open])

  async function signOut() {
    setOpen(false)
    await auth.logout()
    await navigate({ to: '/', replace: true })
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account: ${user.name}`}
        className="flex items-center gap-1 rounded-full p-1 pr-1.5 text-foreground-secondary hover:bg-glass hover:text-ink"
      >
        <Avatar name={user.name} className="size-9 text-sm" />
        <Icon name="chevron-down" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <div
        ref={menuRef}
        id={menuId}
        hidden={!open}
        className="absolute top-full right-0 z-50 mt-2 w-72 rounded-card border border-border-light bg-card p-2 shadow-[var(--shadow-pop)]"
      >
        <div className="flex items-center gap-3 px-3 py-2.5">
          <Avatar name={user.name} className="size-10 text-sm" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{user.name}</p>
            <p className="truncate text-sm text-foreground-muted">{user.email}</p>
          </div>
        </div>
        <div className="my-1 h-px bg-border-light" />
        <Link to="/dashboard/profile" className="menu-item" onClick={() => setOpen(false)}>
          <Icon name="user" className="size-4.5 text-foreground-muted" />
          Profile & settings
        </Link>
        <AiModeMenuRow />
        <DarkModeMenuRow />
        <button type="button" className="menu-item" onClick={() => void signOut()}>
          <Icon name="logout" className="size-4.5 text-foreground-muted" />
          Sign out
        </button>
      </div>
    </div>
  )
}

/**
 * Dark mode in the account menu, on phones, where the masthead keeps only Ask
 * and the account. A row with its switch (the whole row toggles it), like AI
 * mode; the menu stays open so the change shows. Large screens keep the
 * masthead's own toggle.
 */
function DarkModeMenuRow() {
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot)
  const titleId = useId()
  return (
    <label className="menu-item cursor-pointer justify-between lg:hidden">
      <span className="flex items-center gap-[0.65rem]">
        <Icon name="moon" className="size-4.5 text-foreground-muted" />
        <span id={titleId}>Dark mode</span>
      </span>
      <Switch size="sm" checked={theme === 'dark'} onChange={(dark) => setTheme(dark ? 'dark' : 'light')} labelledBy={titleId} />
    </label>
  )
}

/** Phone navigation: four destinations with Add in the middle, where the thumb rests. The current one sits on a soft pill. */
function BottomNav() {
  const { openQuickAdd } = useQuickAdd()
  const link =
    'group flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-foreground-muted aria-[current=page]:text-accent-text'
  const render = (item: NavItem) => (
    <Link key={item.to} to={item.to} activeOptions={{ exact: item.exact ?? false, includeSearch: false }} className={link}>
      <span className="flex h-7 w-14 items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-accent-bg">
        <Icon name={item.icon} className="size-5" />
      </span>
      {item.short}
    </Link>
  )
  return (
    <nav
      aria-label="Main"
      // The bar owns the bottom inset (the home indicator) and, in landscape, the side ones.
      className="safe-x flex shrink-0 items-stretch border-t border-border-light bg-card/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      {NAV_ITEMS.slice(0, 2).map(render)}
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={() => openQuickAdd()}
          className="btn btn-primary size-12 rounded-full p-0 shadow-[var(--shadow-pop)]"
          aria-label="Add a transaction"
        >
          <Icon name="plus" className="size-6" />
        </button>
      </div>
      {NAV_ITEMS.slice(2).map(render)}
    </nav>
  )
}
