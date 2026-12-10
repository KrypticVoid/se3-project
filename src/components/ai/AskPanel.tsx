import { useEffect, useId, useRef } from 'react'
import { Icon } from '~/components/ui/Icon'
import { useAskOrora } from '~/hooks/useAskOrora'
import * as messages from '~/paraglide/messages.js'

/** A small chat over the current page: a card in the corner on large screens, a sheet on phones. */
export function AskPanel() {
  const { setSlot, closePanel, expand } = useAskOrora()
  const titleId = useId()
  const ref = useRef<HTMLElement>(null)

  // Escape from inside the panel, or with nothing focused; a field on the page keeps its own Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target as Node
      if (target === document.body || ref.current?.contains(target)) closePanel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [closePanel])

  return (
    <>
      <div aria-hidden="true" onClick={closePanel} className="absolute inset-0 z-30 bg-overlay animate-settle lg:hidden" />
      <section
        ref={ref}
        role="dialog"
        aria-labelledby={titleId}
        className="absolute z-30 flex flex-col overflow-hidden border border-border-light bg-card shadow-[var(--shadow-pop)] max-lg:inset-x-0 max-lg:top-3 max-lg:bottom-0 max-lg:animate-sheet-up max-lg:rounded-t-card max-lg:border-x-0 max-lg:border-b-0 lg:right-6 lg:bottom-6 lg:h-[min(40rem,calc(100%-3rem))] lg:w-[25rem] lg:animate-settle lg:rounded-card"
      >
        <header className="flex shrink-0 items-center gap-1 border-b border-border-light py-2 pr-2 pl-4">
          <Icon name="sparkle" className="size-4 text-accent-text" />
          <h2 id={titleId} className="mr-auto ml-1.5 text-sm font-semibold text-ink">
            {messages.ai_panel_title()}
          </h2>
          <button type="button" onClick={expand} className="btn btn-ghost size-9 min-h-9 p-0" aria-label={messages.ai_panel_expand()}>
            <Icon name="expand" className="size-4" />
          </button>
          <button type="button" onClick={closePanel} className="btn btn-ghost size-9 min-h-9 p-0" aria-label={messages.common_close()}>
            <Icon name="close" className="size-[1.125rem]" />
          </button>
        </header>
        <div ref={setSlot} className="flex min-h-0 flex-1 flex-col" />
      </section>
    </>
  )
}
