import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { PlanPage } from '~/components/dashboard/plan/PlanPage'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/budgets')({
  head: () => ({ meta: [{ title: messages.shell_meta_plan_title() }] }),
  validateSearch: z.object({
    // Opens the matching form (the add dialog's "Create a savings goal", the chart's "start a goal").
    create: z.enum(['budget', 'save', 'debt']).optional().catch(undefined),
    view: z.enum(['budgets', 'goals']).optional().catch(undefined),
    // The budget or goal in the detail; a stale one falls back quietly.
    id: z.string().max(48).optional().catch(undefined),
  }),
  component: PlanPage,
})
