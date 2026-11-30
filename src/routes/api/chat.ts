import { createFileRoute } from '@tanstack/react-router'

// Ask ORORA: GET says whether a model is configured; POST runs one chat turn (src/server/chat.server.ts).
async function handle({ request }: { request: Request }) {
  const { handleChat } = await import('~/server/chat.server')
  return handleChat(request)
}

export const Route = createFileRoute('/api/chat')({
  server: { handlers: { GET: handle, POST: handle } },
})
