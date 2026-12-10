import * as messages from '~/paraglide/messages.js'

export function AskOpening() {
  return <p className="m-auto py-10 text-sm text-foreground-muted">{messages.ai_opening()}</p>
}
