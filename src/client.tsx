// Custom client entry (Start uses src/client.tsx in place of its default).
// It matches the default entry. The mock bank (MSW) isn't started here: it
// loads on demand (src/lib/mocking.ts), so hydration never waits for it.
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  )
})
