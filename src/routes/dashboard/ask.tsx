import { createFileRoute } from '@tanstack/react-router'
import { AskPage } from '~/components/ai/AskPage'

export const Route = createFileRoute('/dashboard/ask')({
  head: () => ({ meta: [{ title: 'Ask ORORA · ORORA' }] }),
  component: AskPage,
})
