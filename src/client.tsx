// Custom client entry (Start uses src/client.tsx in place of its default).
// It matches the default entry, except that it starts the MSW mock API before
// hydrating, so the very first request the app makes is already intercepted.
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
async function enableMocking() {
  // Same condition as `mocksEnabled` in ~/lib/env, written inline so the bundler
  // can constant-fold it and drop MSW from production builds entirely.
  if (import.meta.env.VITE_ENABLE_MSW === 'false') return
  // Dynamic import keeps MSW and the handlers out of the production bundle.
  const { worker } = await import('./mocks/browser')
  // 'bypass': anything without a handler (Vite modules, assets, real routes) goes to the network.
  await worker.start({ onUnhandledFrame: 'bypass' })
}

enableMocking()
  .catch((error) => console.error('[MSW] Failed to start the mock API:', error))
  .then(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <StartClient />
        </StrictMode>,
      )
    })
  })
