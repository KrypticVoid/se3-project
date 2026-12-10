import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** Exactly what's sent, for whoever wants to know, out of the way of whoever doesn't. */
export function WhatLeaves() {
  return (
    <details className="group mt-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-foreground-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" className="size-4 transition-transform group-open:rotate-90" />
        {messages.profile_ai_leaves_summary()}
      </summary>
      <ul className="mt-1 flex flex-col gap-2 pb-1 pl-5.5 text-sm leading-relaxed text-foreground-secondary">
        <li>
          <ParaglideMessage message={messages.profile_ai_leaves_ask} markup={{ term: ({ children }) => <span className="text-ink">{children}</span> }} />
        </li>
        <li>
          <ParaglideMessage message={messages.profile_ai_leaves_read} markup={{ term: ({ children }) => <span className="text-ink">{children}</span> }} />
        </li>
        <li>
          <ParaglideMessage message={messages.profile_ai_leaves_sort} markup={{ term: ({ children }) => <span className="text-ink">{children}</span> }} />
        </li>
        <li>{messages.profile_ai_leaves_where()}</li>
      </ul>
    </details>
  )
}
