import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { OverviewPage } from '~/components/dashboard/OverviewPage'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: messages.shell_meta_overview_title() }] }),
  // ?lines=food,cat:dining (a link from an insight) beats the chart lines remembered on this device.
  validateSearch: z.object({ lines: z.string().max(120).optional().catch(undefined) }),
  component: OverviewPage,
})
