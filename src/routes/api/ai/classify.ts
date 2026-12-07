import { createFileRoute } from '@tanstack/react-router'

// Categories for a statement's new purchases, before import.
export const Route = createFileRoute('/api/ai/classify')({
  server: {
    handlers: {
      POST: async ({ request }) => (await import('~/server/ai-tasks.server')).handleClassify(request),
    },
  },
})
