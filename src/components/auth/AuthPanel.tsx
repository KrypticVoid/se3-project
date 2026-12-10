import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { useAuth } from '~/hooks/useAuth'
import { safeRedirectPath, type User } from '~/lib/auth'
import { needsWelcome } from '~/lib/onboarding'
import * as messages from '~/paraglide/messages.js'
import type { AuthMode } from './auth-modes'
import { AuthPanelSkeleton } from './AuthPanelSkeleton'
import { Avatar } from './Avatar'
import { Login } from './Login'
import { Recover } from './Recover'
import { Register } from './Register'
import { SignedOutNote } from './SignedOutNote'

const routeApi = getRouteApi('/')

export function AuthPanel() {
  const auth = useAuth()
  const { redirect, auth: mode = 'signin' } = routeApi.useSearch()
  const navigate = useNavigate()
  // Carried from sign-up to sign-in ("Sign in instead"); kept in memory, never in the URL.
  const [email, setEmail] = useState<string | undefined>()
  // A new account is opening: say so, rather than "Welcome back".
  const [opening, setOpening] = useState(false)

  const show = (next: AuthMode, withEmail?: string) => {
    setEmail(withEmail)
    void navigate({ to: '/', search: (previous) => ({ ...previous, auth: next }) })
  }

  // Each switch moves focus to the new form's heading, so keyboard users aren't left on nothing.
  const shownMode = useRef(mode)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (shownMode.current === mode) return
    shownMode.current = mode
    // Sign-in with a carried email has already put focus in its password field.
    if (document.activeElement instanceof HTMLInputElement && panel.current?.contains(document.activeElement)) return
    panel.current?.querySelector<HTMLElement>('[data-auth-heading]')?.focus({ preventScroll: true })
  }, [mode])

  const handleSuccess = (_user: User) => {
    void navigate({ href: safeRedirectPath(redirect), replace: true })
  }

  if (auth.status === 'unknown') return <AuthPanelSkeleton />

  if (auth.status === 'authenticated') {
    if (opening) {
      return (
        <div role="status" className="flex flex-col items-center py-10 text-center">
          <Illustration name="padlock" className="w-24" />
          <p className="mt-3 font-display text-xl text-ink">{messages.auth_opening_title()}</p>
          <p className="mt-1 text-sm text-foreground-secondary">{messages.auth_opening_body()}</p>
        </div>
      )
    }
    const settingUp = needsWelcome(auth.user)
    return (
      <div>
        <div className="flex items-center gap-3">
          <Avatar name={auth.user.name} className="size-12 text-lg" />
          <div className="min-w-0">
            <p className="text-sm text-foreground-secondary">{settingUp ? messages.auth_greeting_setting_up() : messages.auth_greeting_back()}</p>
            <p className="truncate font-display text-xl text-ink">{auth.user.name}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <Link to={settingUp ? '/dashboard/welcome' : '/dashboard'} className="btn btn-primary w-full px-5 py-3">
            {settingUp ? messages.auth_finish_setup() : messages.auth_open_dashboard()}
            <Icon name="arrow-right" className="size-4" />
          </Link>
          <button type="button" onClick={() => void auth.logout()} className="btn btn-secondary w-full px-5 py-3">
            {messages.common_sign_out()}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div ref={panel}>
      <SignedOutNote />
      {mode === 'recover' ? (
        <Recover onSuccess={handleSuccess} onBack={() => show('signin')} />
      ) : mode === 'signin' ? (
        <Login
          // A fresh form for a carried email, so it fills in even if sign-in was already showing.
          key={email ?? ''}
          defaultEmail={email}
          onSuccess={handleSuccess}
          onSwitchToRegister={() => show('signup')}
          onForgotPassword={() => show('recover')}
        />
      ) : (
        <Register onSuccess={handleSuccess} onSwitchToLogin={(typed) => show('signin', typed)} onOpening={() => setOpening(true)} />
      )}
    </div>
  )
}
