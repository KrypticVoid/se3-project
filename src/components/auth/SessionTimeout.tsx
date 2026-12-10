import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useEffect, useState } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { keepSessionAlive, logout, signOutInactive } from '~/lib/auth-client'
import { ACTIVITY_PING_MS, idleState, lastActivity, markActive, sameIdleState, type IdleState } from '~/lib/session-idle'
import * as messages from '~/paraglide/messages.js'

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const
// Stamping every mouse move would wake the other tabs for nothing.
const STAMP_EVERY_MS = 5_000

/** Signs out after 15 minutes without activity in any tab, asking "Still there?" a minute before. */
export function SessionTimeout() {
  const [state, setState] = useState<IdleState>({ phase: 'active' })

  useEffect(() => {
    let stamped = 0
    // Signing in or loading the page has just reached the server.
    let pinged = Date.now()
    let ended = false

    const check = () => {
      if (ended) return
      const next = idleState(lastActivity(), Date.now())
      if (next.phase === 'ended') {
        ended = true
        void signOutInactive()
      }
      setState((previous) => (sameIdleState(previous, next) ? previous : next))
    }

    // Once the prompt shows, only its button keeps the session.
    const onActivity = () => {
      const now = Date.now()
      // Most moves land between a stamp and a ping, with nothing to do: skip reading the shared clock.
      if (now - stamped < STAMP_EVERY_MS && now - pinged < ACTIVITY_PING_MS) return
      if (idleState(lastActivity(now), now).phase !== 'active') return
      if (now - stamped >= STAMP_EVERY_MS) {
        stamped = now
        markActive(now)
      }
      if (now - pinged >= ACTIVITY_PING_MS) {
        pinged = now
        void keepSessionAlive()
      }
    }

    const timer = setInterval(check, 1_000)
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { capture: true, passive: true })
    document.addEventListener('visibilitychange', check)
    window.addEventListener('storage', check)
    return () => {
      clearInterval(timer)
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, { capture: true })
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('storage', check)
    }
  }, [])

  // Also the dialog's close event, which follows the button's own close: answer once.
  function stay() {
    if (state.phase !== 'warning') return
    markActive()
    void keepSessionAlive()
    setState({ phase: 'active' })
  }

  const secondsLeft = state.phase === 'warning' ? state.secondsLeft : 0
  return (
    <Dialog open={state.phase === 'warning'} onClose={stay} title={messages.auth_idle_title()} description={messages.auth_idle_description()}>
      <DialogBody>
        <p className="text-md text-foreground-secondary">
          <ParaglideMessage
            message={messages.auth_idle_body}
            inputs={{ seconds: secondsLeft }}
            markup={{ count: ({ children }) => <span className="font-semibold text-ink tabular-nums">{children}</span> }}
          />
        </p>
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={() => void logout()} className="btn btn-ghost px-4">
          {messages.common_sign_out()}
        </button>
        <button type="button" onClick={stay} data-autofocus className="btn btn-primary px-5">
          {messages.auth_idle_stay()}
        </button>
      </DialogFooter>
    </Dialog>
  )
}
