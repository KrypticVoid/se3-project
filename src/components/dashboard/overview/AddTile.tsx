import { QUICK_ADD_KINDS } from '~/components/dashboard/quick-add/quick-add-kinds'
import { Icon } from '~/components/ui/Icon'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import { usePreferences } from '~/hooks/usePreferences'
import * as messages from '~/paraglide/messages.js'

const ADD_KEY = 'N'

/** Opens the add flow, or one of its kinds straight at the amount question. */
export function AddTile({ className = '' }: { className?: string }) {
  const { openQuickAdd } = useQuickAdd()
  const { shortcuts } = usePreferences()
  return (
    <section aria-label={messages.overview_add_label()} className={`glass min-w-0 flex-col justify-between gap-4 p-4 lg:short:gap-3 lg:short:p-3.5 ${className}`}>
      <button
        type="button"
        onClick={() => openQuickAdd()}
        aria-keyshortcuts={shortcuts ? ADD_KEY : undefined}
        className="group -m-1 flex items-center gap-3 rounded-control p-1 text-left"
      >
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-bg text-accent-text transition-[transform,background-color] duration-200 group-hover:scale-105 group-hover:bg-accent-bg-strong">
          <Icon name="plus" className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-md font-medium text-ink group-hover:underline">{messages.overview_add_title()}</span>
          <span className="mt-0.5 block truncate text-sm text-foreground-muted">
            {messages.overview_add_hint()}
            {shortcuts && (
              <>
                {' · '}
                <kbd className="key">{ADD_KEY}</kbd>
              </>
            )}
          </span>
        </span>
      </button>
      <div className="grid grid-cols-2 gap-2">
        {QUICK_ADD_KINDS.map((kind) => (
          <button
            key={kind.id}
            type="button"
            onClick={() => openQuickAdd({ kind: kind.id })}
            className="btn btn-secondary min-h-9 justify-start gap-2 px-3 text-sm lg:short:min-h-8"
          >
            <Icon name={kind.icon} className="size-4 text-foreground-muted" />
            {kind.label}
          </button>
        ))}
      </div>
    </section>
  )
}
