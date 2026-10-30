import { createFileRoute } from '@tanstack/react-router'

// Server routes live beside page routes; `server.handlers` are raw HTTP endpoints that never ship to the client.
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: () => Response.json({ ok: true }),
    },
  },
})
