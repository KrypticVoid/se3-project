import { createFileRoute } from '@tanstack/react-router'
import { AskPage } from '~/components/ai/AskPage'
import { m } from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/ask')({
  head: () => ({ meta: [{ title: m.shell_meta_ask_title() }] }),
  component: AskPage,
})
