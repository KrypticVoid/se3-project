import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto my-auto flex max-w-lg flex-col items-center px-6 py-10 text-center">
      <Illustration name="compass" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-bold text-ink">{messages.shell_load_error_title()}</h2>
      <p className="mt-1 text-sm text-foreground-secondary">{message}</p>
      <button type="button" onClick={onRetry} className="btn btn-primary mt-5 px-5">
        {messages.common_try_again()}
      </button>
    </div>
  )
}
