// The mock bank (MSW) starts on demand: the first time the app calls one of its
// endpoints, or when the dashboard opens. Pages that never talk to the bank (the
// sign-in page) never download it, and nothing waits for it before the page
// becomes interactive. Sign-in (/api/auth/*), the account's backup (/api/backup), feature flags
// (/api/flags), analytics settings (/api/analytics) and Ask ORORA (/api/chat) are real and never mocked.

let started: Promise<void> | null = null

export function ensureMocking(): Promise<void> {
  // Written inline (not via ~/lib/env) so the bundler can constant-fold it and
  // drop MSW from builds made with VITE_ENABLE_MSW=false.
  if (import.meta.env.VITE_ENABLE_MSW === 'false' || typeof window === 'undefined') return Promise.resolve()
  started ??= import('~/mocks/browser')
    // 'bypass': anything without a handler (Vite modules, assets, real routes) goes to the network.
    .then(({ worker }) => worker.start({ onUnhandledFrame: 'bypass' }))
    .then(() => undefined)
    .catch((error: unknown) => {
      started = null
      console.error('[MSW] Failed to start the mock bank:', error)
    })
  return started
}

/** Whether a path is answered by the mock bank rather than the server. */
export const isMocked = (path: string) =>
  path.startsWith('/api/') &&
  !path.startsWith('/api/auth/') &&
  !path.startsWith('/api/backup') &&
  path !== '/api/health' &&
  path !== '/api/flags' &&
  path !== '/api/analytics' &&
  path !== '/api/chat'
