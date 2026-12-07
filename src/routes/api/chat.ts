import { createFileRoute } from '@tanstack/react-router'

// GET says whether a model is configured; POST runs one chat turn.
async function handle({ request }: { request: Request }) {
  const { handleChat } = await import('~/server/chat.server')
  return handleChat(request)
}

export const Route = createFileRoute('/api/chat')({
  server: { handlers: { GET: handle, POST: handle } },
})
