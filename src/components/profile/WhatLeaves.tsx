import { Icon } from '~/components/ui/Icon'

/** Exactly what's sent, for whoever wants to know, out of the way of whoever doesn't. */
export function WhatLeaves() {
  return (
    <details className="group mt-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-foreground-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" className="size-4 transition-transform group-open:rotate-90" />
        What leaves this device
      </summary>
      <ul className="mt-1 flex flex-col gap-2 pb-1 pl-5.5 text-sm leading-relaxed text-foreground-secondary">
        <li>
          <span className="text-ink">Asking a question:</span> your question, and the figures ORORA looks up to answer it.
        </li>
        <li>
          <span className="text-ink">ORORA’s read:</span> the period’s totals, categories, top merchants, budgets and goals.
        </li>
        <li>
          <span className="text-ink">Sorting a statement:</span> the names and amounts of purchases ORORA hasn’t seen before.
        </li>
        <li>They go to Claude, from Anthropic, to write the answer. ORORA keeps no copy.</li>
      </ul>
    </details>
  )
}
