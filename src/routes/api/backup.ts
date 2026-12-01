import { createFileRoute } from '@tanstack/react-router'

// The account's sealed settings backup: GET to catch up, PUT to save.
async function handle({ request }: { request: Request }) {
  const { handleBackup } = await import('~/server/backup-api.server')
  return handleBackup(request)
}

export const Route = createFileRoute('/api/backup')({
  server: { handlers: { GET: handle, PUT: handle } },
})
