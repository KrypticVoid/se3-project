// The mock bank loads on demand (src/lib/mocking.ts), so hydration never waits for it.
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
import { releaseOldMockWorker } from '~/lib/mocking'

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  )
})

void releaseOldMockWorker()
