import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'

export function RootError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div role="alert" className="mx-auto flex h-dvh w-full max-w-6xl flex-col justify-center px-4 sm:px-6">
      <Illustration name="compass" className="mb-2 -ml-4 w-36" />
      <h1 className="font-display text-3xl font-bold text-ink">{messages.shell_error_title()}</h1>
      <p className="mt-2 text-foreground-secondary">{messages.shell_root_error_body()}</p>
      <button
        type="button"
        className="btn btn-primary mt-6 self-start px-5"
        onClick={() => {
          reset()
          void router.invalidate()
        }}
      >
        {messages.common_try_again()}
      </button>
    </div>
  )
}
