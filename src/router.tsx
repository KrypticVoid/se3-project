import { createRouter } from '@tanstack/react-router'
import { getGlobalStartContext } from '@tanstack/react-start'
import { PageError } from '~/components/app/PageError'
import { routeTree } from './routeTree.gen'

/** The CSP nonce minted in src/start.ts; there's none in the browser. */
function requestNonce(): string | undefined {
  try {
    return (getGlobalStartContext() as { nonce?: string } | undefined)?.nonce
  } catch {
    return undefined
  }
}

// Called per request on the server, so router state never leaks between users.
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Phones scroll the page inside this element, so new pages start at its top.
    scrollToTopSelectors: ['[data-page-scroller]'],
    // A page's error stays in that page; the shell, decrypted data and chat carry on.
    defaultErrorComponent: PageError,
    defaultPreload: 'intent',
    // So the strict CSP lets the router's inline scripts run.
    ssr: { nonce: requestNonce() },
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
