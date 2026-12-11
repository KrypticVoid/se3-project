import * as messages from '~/paraglide/messages.js'
import { safeRedirectPath, type SetupState, type User } from './auth'
import { addMonths, startOfMonth, type IsoDate } from './dates'
import type { Period } from './spending/schema'

// Worked out from the server's view of the account, never the URL, so every device agrees.

export type WelcomeStep =
  /** The new recovery code is still in memory on this device. */
  | 'recovery-show'
  /** It isn't (a reload, another device): the password makes a fresh one. */
  | 'recovery-renew'
  | 'start'
  | 'done'

const DONE: SetupState = { recoverySaved: true, started: true }

/** The demo account, and an older server that doesn't say, count as set up. */
export function setupOf(user: Pick<User, 'setup' | 'demo'>): SetupState {
  return user.demo ? DONE : (user.setup ?? DONE)
}

export const needsWelcome = (user: Pick<User, 'setup' | 'demo'>) => !setupOf(user).started

export function welcomeStep(setup: SetupState | undefined, hasCode: boolean): WelcomeStep {
  if (!setup || setup.started) return 'done'
  if (!setup.recoverySaved) return hasCode ? 'recovery-show' : 'recovery-renew'
  return 'start'
}

export function stepLine(step: WelcomeStep): string | null {
  if (step === 'done') return null
  return messages.welcome_step_line({ step: step === 'start' ? 2 : 1, total: 2 })
}

/** The in-app page a deep link was heading to; never the welcome itself or anywhere off-site. */
export function afterWelcome(next: string | undefined): string {
  const path = safeRedirectPath(next, '/dashboard')
  if (!/^\/dashboard(?:[/?#]|$)/.test(path) || /^\/dashboard\/welcome(?:[/?#]|$)/.test(path)) return '/dashboard'
  return path
}

/** The overview period that shows a just-imported statement, chosen by its last day. */
export function periodShowing(statementTo: IsoDate, today: IsoDate): Period {
  if (statementTo >= startOfMonth(today)) return 'this-month'
  if (statementTo >= startOfMonth(addMonths(today, -1))) return 'last-month'
  if (statementTo >= startOfMonth(addMonths(today, -2))) return '3m'
  if (statementTo >= startOfMonth(addMonths(today, -5))) return '6m'
  return '12m'
}

/** Linking a bank now, or starting with statements and their own entries. */
export type StartWith = 'bank' | 'manual'

const START_WITH_KEY = 'orora.start-with'

/** The answer from sign-up, kept on this device until the welcome uses it; the server never hears it. */
export function rememberStartWith(choice: StartWith) {
  try {
    localStorage.setItem(START_WITH_KEY, choice)
  } catch {
    // Private mode: the welcome simply asks again.
  }
}

export function startWith(): StartWith | null {
  try {
    const stored = localStorage.getItem(START_WITH_KEY)
    return stored === 'bank' || stored === 'manual' ? stored : null
  } catch {
    return null
  }
}

export function forgetStartWith() {
  try {
    localStorage.removeItem(START_WITH_KEY)
  } catch {
    // Nothing kept, nothing to forget.
  }
}
