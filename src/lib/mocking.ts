import * as messages from '~/paraglide/messages.js'
import { bankSourceFor, liveBankPath, type BankSource } from './bank-source'
import { DEFAULT_FLAGS } from './flags'

// Loads the in-page simulated bank on first use (left out with VITE_MOCK_BANK=false); see bank-source.ts.

type Answer = (request: Request) => Promise<Response | null>
let bank: Promise<Answer> | null = null

/** Starts loading the mock bank, so the dashboard's first request doesn't wait; null when it's off. */
export function preloadMockBank(): Promise<Answer> | null {
  // Inline, not MOCKS_ENABLED, so the bundler constant-folds it and drops the mock bank when it's off.
  if (import.meta.env.SSR || (import.meta.env.VITE_MOCK_BANK ?? import.meta.env.VITE_ENABLE_MSW) === 'false') return null
  bank ??= import('~/mocks/bank-api')
    .then((module) => module.answer)
    .catch((error: unknown) => {
      bank = null
      throw error
    })
  return bank
}

const notFound = () =>
  new Response(JSON.stringify({ error: { code: 'not_found', message: messages.error_not_found() } }), { status: 404, headers: { 'Content-Type': 'application/json' } })

/** Where this account's bank data comes from right now. */
export async function bankSource(): Promise<BankSource> {
  const simulatedBuilt = !(import.meta.env.SSR || (import.meta.env.VITE_MOCK_BANK ?? import.meta.env.VITE_ENABLE_MSW) === 'false')
  if (!simulatedBuilt) return 'live'
  // Loaded here, not imported above: both already sit in the page by the time a bank request is made.
  const [{ authStore }, { loadFlags }] = await Promise.all([import('./auth-client'), import('./flags-client')])
  const state = authStore.getSnapshot()
  const user = state.status === 'authenticated' ? state.user : null
  const flags = user && !user.demo ? await loadFlags(user.id) : DEFAULT_FLAGS
  return bankSourceFor(user, flags, simulatedBuilt)
}

/** fetch() for the bank's routes, to the simulated bank or the live one; stopped by `init.signal` like fetch. */
export async function bankFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { signal } = init
  signal?.throwIfAborted()
  if ((await bankSource()) === 'live') return fetch(liveBankPath(path), init)
  const loading = preloadMockBank()
  if (!loading) return fetch(liveBankPath(path), init)
  const answer = await loading
  const answered = answer(new Request(new URL(path, window.location.origin), init)).then((response) => response ?? notFound())
  if (!signal) return answered
  return new Promise<Response>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    answered.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/** The mock bank used to run in a service worker (MSW). Browsers that registered it let go of it. */
export async function releaseOldMockWorker() {
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(registrations.filter((registration) => registration.active?.scriptURL.endsWith('/mockServiceWorker.js')).map((registration) => registration.unregister()))
  } catch {
    // Private windows and some browsers keep service workers away from pages: nothing to release.
  }
}

/** The bank's routes: everything under /api/ that ORORA's own server answers is listed here as not. */
export const isMocked = (path: string) =>
  path.startsWith('/api/') &&
  !path.startsWith('/api/auth/') &&
  !path.startsWith('/api/bank/') &&
  !path.startsWith('/api/backup') &&
  path !== '/api/health' &&
  path !== '/api/flags' &&
  path !== '/api/analytics' &&
  path !== '/api/chat'
