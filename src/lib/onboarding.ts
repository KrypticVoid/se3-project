import { safeRedirectPath, type SetupState, type User } from './auth'
import { addMonths, startOfMonth, type IsoDate } from './dates'
import type { Period } from './spending/schema'

/*
 * The welcome a new account goes through once (src/routes/dashboard/welcome.tsx),
 * worked out from what the server says about the account, never from the URL
 * or this device: a refresh, Back, or a second device all land on the same step.
 *
 *  1. Keep a way back in: the recovery code, until the person confirms they
 *     kept it. Without it a forgotten password means losing the data.
 *  2. How would you like to start: a bank, a statement, or nothing yet.
 */

export type WelcomeStep =
  /** The recovery code is in memory on this device: show it and ask them to confirm. */
  | 'recovery-show'
  /** It isn't (a reload, a closed tab, another device): the password makes a fresh one. */
  | 'recovery-renew'
  | 'start'
  | 'done'

const DONE: SetupState = { recoverySaved: true, started: true }

/** The account's setup. The demo account, and an older server that doesn't say, count as set up. */
export function setupOf(user: Pick<User, 'setup' | 'demo'>): SetupState {
  return user.demo ? DONE : (user.setup ?? DONE)
}

/** Whether the dashboard should send this person to the welcome first. */
export const needsWelcome = (user: Pick<User, 'setup' | 'demo'>) => !setupOf(user).started

/** Which step to show, from the server's flags and whether this device still holds the new code. */
export function welcomeStep(setup: SetupState | undefined, hasCode: boolean): WelcomeStep {
  if (!setup || setup.started) return 'done'
  if (!setup.recoverySaved) return hasCode ? 'recovery-show' : 'recovery-renew'
  return 'start'
}

/** "Step 1 of 2", in words: the only sense of progress the welcome gives. */
export function stepLine(step: WelcomeStep): string | null {
  if (step === 'done') return null
  return step === 'start' ? 'Step 2 of 2' : 'Step 1 of 2'
}

/**
 * Where to go once the welcome is done: the page inside the app the person was
 * heading to (a deep link that sent them here), never the welcome itself, and
 * never anywhere off this site.
 */
export function afterWelcome(next: string | undefined): string {
  const path = safeRedirectPath(next, '/dashboard')
  if (!/^\/dashboard(?:[/?#]|$)/.test(path) || /^\/dashboard\/welcome(?:[/?#]|$)/.test(path)) return '/dashboard'
  return path
}

/**
 * The overview period that shows a statement someone just brought in: its last
 * day decides. A statement for last month opens on last month, not on an
 * empty "this month" that would look like nothing happened.
 */
export function periodShowing(statementTo: IsoDate, today: IsoDate): Period {
  if (statementTo >= startOfMonth(today)) return 'this-month'
  if (statementTo >= startOfMonth(addMonths(today, -1))) return 'last-month'
  if (statementTo >= startOfMonth(addMonths(today, -3))) return '3m'
  if (statementTo >= startOfMonth(addMonths(today, -6))) return '6m'
  return '12m'
}
