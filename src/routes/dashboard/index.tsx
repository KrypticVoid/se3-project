import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { OverviewPage } from '~/components/dashboard/OverviewPage'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  // ?lines=food,cat:dining (a link from an insight) beats the chart lines remembered on this device.
  validateSearch: z.object({ lines: z.string().max(120).optional().catch(undefined) }),
  component: OverviewPage,
})
