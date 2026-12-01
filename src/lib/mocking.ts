// Starts on first use, so pages that never talk to the bank never download it.
let started: Promise<void> | null = null

export function ensureMocking(): Promise<void> {
  // Inline, not MOCKS_ENABLED, so the bundler constant-folds it and drops MSW when it's off.
  if (import.meta.env.SSR || import.meta.env.VITE_ENABLE_MSW === 'false' || typeof window === 'undefined') return Promise.resolve()
  started ??= import('~/mocks/browser')
    // 'bypass': requests without a handler (Vite modules, assets, real routes) hit the network.
    .then(({ worker }) => worker.start({ onUnhandledFrame: 'bypass' }))
    .then(() => undefined)
    .catch((error: unknown) => {
      started = null
      console.error('[MSW] Failed to start the mock bank:', error)
    })
  return started
}

export const isMocked = (path: string) =>
  path.startsWith('/api/') &&
  !path.startsWith('/api/auth/') &&
  !path.startsWith('/api/backup') &&
  path !== '/api/health' &&
  path !== '/api/flags' &&
  path !== '/api/analytics' &&
  path !== '/api/chat'
