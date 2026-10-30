import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

// Start calls this per request on the server (and once on the client) so router state never leaks between users.
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Preload route code + loaders on link hover/focus for near-instant navigations.
    defaultPreload: 'intent',
  })
}

// Registers the router type globally so <Link>, useSearch, etc. are fully type-checked.
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
