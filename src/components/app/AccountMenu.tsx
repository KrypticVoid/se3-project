import { useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Avatar } from '~/components/auth/Avatar'
import { Icon } from '~/components/ui/Icon'
import { useAuth } from '~/hooks/useAuth'
import { useDismiss } from '~/hooks/useDismiss'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'

/** Who's signed in, the page's own rows and Sign out; a disclosure, so links and buttons keep their keys. */
export function AccountMenu({ user, children }: { user: User; children?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const auth = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('a, button')?.focus()
  }, [open])

  useDismiss(
    open,
    [menuRef, buttonRef],
    (reason) => {
      setOpen(false)
      if (reason === 'escape') buttonRef.current?.focus()
    },
    { escape: true, focus: true },
  )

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
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={messages.shell_account_menu_label({ name: user.name })}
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
            <p className="truncate font-semibold text-ink">{user.name}</p>
            <p className="truncate text-sm text-foreground-muted">{user.email}</p>
          </div>
        </div>
        <div className="my-1 h-px bg-border-light" />
        {children?.(() => setOpen(false))}
        <button type="button" className="menu-item" onClick={() => void signOut()}>
          <Icon name="logout" className="size-4.5 text-foreground-muted" />
          {messages.common_sign_out()}
        </button>
      </div>
    </div>
  )
}
