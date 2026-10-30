import { createFileRoute } from '@tanstack/react-router'

// `/branches/:branchId` — `$` marks a typed path param. Consider returning a deferred promise from the loader to stream slow data.
// Pick an SSR mode per route here: `true` (default), `'data-only'` (SSR loader, render on client) or `false` (client-only, e.g. maps).
export const Route = createFileRoute('/branches/$branchId/')({
  component: () => null,
})
