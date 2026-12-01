import { createFileRoute } from '@tanstack/react-router'

// The live bank, for accounts with the live-bank flag on (src/server/bank.server.ts).
async function handle({ request, params }: { request: Request; params: { _splat?: string } }) {
  const { handleBank } = await import('~/server/bank.server')
  return handleBank(request, params._splat ?? '')
}

export const Route = createFileRoute('/api/bank/$')({
  server: { handlers: { GET: handle, POST: handle, PATCH: handle, DELETE: handle } },
})
