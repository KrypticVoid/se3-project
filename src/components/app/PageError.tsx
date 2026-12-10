import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'

/** The router's default error, in the page's place, so the frame, data and unsaved work around it stay. */
export function PageError({ error, reset }: ErrorComponentProps) {
  const router = useRouter()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    console.error('[page]', error)
    // Keyboard and screen-reader users land on the message, not on whatever just vanished.
    heading.current?.focus()
  }, [error])

  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
      <Illustration name="compass" className="w-28" />
      <h2 ref={heading} tabIndex={-1} className="mt-3 font-display text-xl text-ink outline-none">
        {messages.shell_page_error_title()}
      </h2>
      <p className="mt-1 max-w-sm text-sm text-foreground-secondary">
        {messages.shell_page_error_body()}
      </p>
      <button
        type="button"
        className="btn btn-primary mt-5 px-5"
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
