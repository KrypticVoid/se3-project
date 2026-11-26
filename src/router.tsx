import { createRouter } from '@tanstack/react-router'
import { getGlobalStartContext } from '@tanstack/react-start'
import { routeTree } from './routeTree.gen'

/** The CSP nonce minted for this request in src/start.ts (server only; the browser doesn't need it). */
function requestNonce(): string | undefined {
  try {
    return (getGlobalStartContext() as { nonce?: string } | undefined)?.nonce
  } catch {
    return undefined
  }
}

// Start calls this per request on the server (and once on the client) so router state never leaks between users.
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Preload route code + loaders on link hover/focus for near-instant navigations.
    defaultPreload: 'intent',
    // Inline scripts the router writes carry the nonce, so a strict CSP lets them run.
    ssr: { nonce: requestNonce() },
  })
}

// Registers the router type globally so <Link>, useSearch, etc. are fully type-checked.
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
