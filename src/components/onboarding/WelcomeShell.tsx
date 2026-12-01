import { useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Avatar from '~/components/auth/Avatar'
import { OroraMark } from '~/components/brand/OroraMark'
import { Icon } from '~/components/ui/Icon'
import ThemeToggle from '~/components/ui/ThemeToggle'
import { useAuth } from '~/hooks/useAuth'
import type { User } from '~/lib/auth'

/**
 * The welcome's frame: the aurora, the logo, and a way to sign out, around
 * one calm column in the middle. No navigation and no bottom bar: there's
 * nothing to go to yet, and one thing to decide. The page never scrolls; on a
 * very short screen the column scrolls inside itself.
 */
export function WelcomeShell({ user, children }: { user: User; children: ReactNode }) {
  return (
    <div className="aurora safe-x flex h-dvh flex-col overflow-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-5 sm:px-7 lg:h-[4.5rem] lg:px-10">
          {/* Not a link: until the welcome is done, there's nowhere else to go. */}
          <p className="flex items-center gap-2 text-lg leading-none font-semibold tracking-tight text-ink lg:text-xl">
            <OroraMark className="h-[1.15em] w-auto shrink-0" />
            ORORA
          </p>
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle />
            <AccountMenu user={user} />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col outline-none">
        <div className="scroll-area flex min-h-0 flex-1 flex-col">
          <div className="mx-auto my-auto w-full max-w-[30rem] px-5 pt-2 pb-8 sm:max-w-[33rem] sm:px-6 sm:pb-12">{children}</div>
        </div>
      </main>
    </div>
  )
}

/** Who's signed in, and Sign out: the only way off the welcome. A disclosure, like the app's own account menu. */
function AccountMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const auth = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('button')?.focus()
    const outside = (target: EventTarget | null) =>
      !menuRef.current?.contains(target as Node) && !buttonRef.current?.contains(target as Node)
    const onPointer = (event: PointerEvent) => outside(event.target) && setOpen(false)
    const onFocus = (event: FocusEvent) => outside(event.target) && setOpen(false)
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('keydown', onKey)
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
        className="absolute top-full right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2.5rem)] rounded-card border border-border-light bg-card p-2 shadow-[var(--shadow-pop)]"
      >
        <div className="flex items-center gap-3 px-3 py-2.5">
          <Avatar name={user.name} className="size-10 text-sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{user.name}</p>
            <p className="truncate text-sm text-foreground-muted">{user.email}</p>
          </div>
        </div>
        <div className="my-1 h-px bg-border-light" />
        <button type="button" className="menu-item" onClick={() => void signOut()}>
          <Icon name="logout" className="size-4.5 text-foreground-muted" />
          Sign out
        </button>
      </div>
    </div>
  )
}
