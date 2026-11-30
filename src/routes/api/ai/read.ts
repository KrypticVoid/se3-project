import { createFileRoute } from '@tanstack/react-router'

// ORORA's read of a period, for the overview (src/server/ai-tasks.server.ts).
export const Route = createFileRoute('/api/ai/read')({
  server: {
    handlers: {
      POST: async ({ request }) => (await import('~/server/ai-tasks.server')).handleRead(request),
    },
  },
})
