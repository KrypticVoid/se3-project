import * as messages from '~/paraglide/messages.js'

/** Sized like the sign-in form, so nothing jumps when the session check finishes. */
export function AuthPanelSkeleton() {
  return (
    <div aria-busy="true" aria-label={messages.auth_checking_session()} className="animate-pulse">
      <div className="h-7 w-28 rounded-md bg-surface" />
      <div className="mt-2 h-4 w-56 rounded bg-surface" />
      <div className="mt-6 space-y-4">
        <div className="h-18 rounded-control bg-surface" />
        <div className="h-18 rounded-control bg-surface" />
        <div className="h-12 rounded-control bg-surface" />
      </div>
    </div>
  )
}
