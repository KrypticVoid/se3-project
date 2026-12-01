// The mock bank's routes, answered inside the page: no service worker and no network. Handlers are
// written like MSW's (http.get(path, ({ request, params }) => Response)), which this replaces.

export type RouteParams = Record<string, string>
export type Resolver = (info: { request: Request; params: RouteParams }) => Response | Promise<Response>
export type Route = { method: string; pattern: RegExp; keys: string[]; resolve: Resolver }

function route(method: string, path: string, resolve: Resolver): Route {
  const keys: string[] = []
  // "/api/connections/:id/approve" matches one segment per :name, with or without a trailing slash.
  const source = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:([A-Za-z]\w*)/g, (_, key: string) => {
    keys.push(key)
    return '([^/]+)'
  })
  return { method, pattern: new RegExp(`^${source}/?$`), keys, resolve }
}

export const http = {
  get: (path: string, resolve: Resolver) => route('GET', path, resolve),
  post: (path: string, resolve: Resolver) => route('POST', path, resolve),
  patch: (path: string, resolve: Resolver) => route('PATCH', path, resolve),
  delete: (path: string, resolve: Resolver) => route('DELETE', path, resolve),
}

/** A JSON response. (Response.json() would do, but Safari only has it from 17.) */
export function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set('Content-Type', 'application/json')
  return new Response(JSON.stringify(body), { ...init, headers })
}

/** Simulated latency. */
export const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Answers with the first route matching the method and path; null when none does. */
export function createRouter(routes: readonly Route[]) {
  return async (request: Request): Promise<Response | null> => {
    const { pathname } = new URL(request.url)
    for (const { method, pattern, keys, resolve } of routes) {
      if (method !== request.method) continue
      const match = pattern.exec(pathname)
      if (!match) continue
      const params = Object.fromEntries(keys.map((key, i) => [key, decodeURIComponent(match[i + 1] ?? '')]))
      return resolve({ request, params })
    }
    return null
  }
}
