import { Link } from '@tanstack/react-router'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'

export function NotFound() {
  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col justify-center px-4 sm:px-6">
      <Illustration name="compass" className="mb-2 -ml-4 w-36" />
      <h1 className="font-display text-3xl font-bold text-ink">{messages.shell_not_found_title()}</h1>
      <p className="mt-2 text-foreground-secondary">{messages.shell_not_found_body()}</p>
      <Link to="/" className="btn btn-primary mt-6 self-start px-5">
        {messages.shell_not_found_home_link()}
      </Link>
    </div>
  )
}
