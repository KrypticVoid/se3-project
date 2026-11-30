import { createFileRoute } from '@tanstack/react-router'

// The account's sealed backup of the customer's own settings: GET to catch up, PUT to save (src/server/backup-api.server.ts).
async function handle({ request }: { request: Request }) {
  const { handleBackup } = await import('~/server/backup-api.server')
  return handleBackup(request)
}

export const Route = createFileRoute('/api/backup')({
  server: { handlers: { GET: handle, PUT: handle } },
})
