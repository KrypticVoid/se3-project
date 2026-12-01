// The mock bank (src/mocks) answers the bank's routes inside the page: no service worker and no
// network. It loads on first use, so pages that never talk to the bank never download it, and
// VITE_MOCK_BANK=false leaves it out of the bundle (bank requests then go to the network).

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
  new Response(JSON.stringify({ error: { code: 'not_found', message: 'Not found.' } }), { status: 404, headers: { 'Content-Type': 'application/json' } })

/** fetch() for the bank's routes: answered by the mock bank in the page, and stopped by `init.signal` like fetch. */
export async function bankFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const loading = preloadMockBank()
  if (!loading) return fetch(path, init)
  const { signal } = init
  signal?.throwIfAborted()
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
    await Promise.all(registrations.filter((r) => r.active?.scriptURL.endsWith('/mockServiceWorker.js')).map((r) => r.unregister()))
  } catch {
    // Private windows and some browsers keep service workers away from pages: nothing to release.
  }
}

export const isMocked = (path: string) =>
  path.startsWith('/api/') &&
  !path.startsWith('/api/auth/') &&
  !path.startsWith('/api/backup') &&
  path !== '/api/health' &&
  path !== '/api/flags' &&
  path !== '/api/analytics' &&
  path !== '/api/chat'
