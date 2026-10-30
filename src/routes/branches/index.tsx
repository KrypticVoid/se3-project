import { createFileRoute } from '@tanstack/react-router'

// `/branches` — the searchable list. Add `validateSearch` (zod) so filters in the URL are typed and shareable.
// Add `loaderDeps` + `loader` so data refetches when those search params change.
export const Route = createFileRoute('/branches/')({
  component: () => null,
})
