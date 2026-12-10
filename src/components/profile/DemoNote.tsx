import * as messages from '~/paraglide/messages.js'

/** Shared demo accounts can't be changed: said where the controls are turned off. */
export function DemoNote() {
  return <p className="mt-2 text-xs text-foreground-muted">{messages.profile_demo_note()}</p>
}
