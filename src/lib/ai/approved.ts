import { registerSignOutCleanup } from '~/lib/session-reset'
import { ToolProblem } from './changes'
import type { Proposal } from './proposals'

// What each approval card showed when it was answered, by tool call, so the change made is the change shown.
const shown = new Map<string, string>()
registerSignOutCleanup(() => shown.clear())

export const CHANGED_SINCE =
  'Nothing was changed: things have moved on since the customer said yes, so this is no longer the change they saw. Look again, and propose it afresh if it still makes sense.'

const fingerprint = (proposal: Proposal) => JSON.stringify([proposal.title, proposal.lines, proposal.note, proposal.problem])

export function rememberAnswer(toolCallId: string, proposal: Proposal) {
  shown.set(toolCallId, fingerprint(proposal))
}

/** Throws a ToolProblem unless the card for this call was answered and still reads the same now. */
export function checkAsShown(toolCallId: string | undefined, now: Proposal) {
  const then = toolCallId === undefined ? undefined : shown.get(toolCallId)
  if (toolCallId !== undefined) shown.delete(toolCallId)
  if (then === undefined || then !== fingerprint(now)) throw new ToolProblem(CHANGED_SINCE)
}
