import { createFileRoute } from '@tanstack/react-router'
import { AskPage } from '~/components/ai/AskPage'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/ask')({
  head: () => ({ meta: [{ title: messages.shell_meta_ask_title() }] }),
  component: AskPage,
})
