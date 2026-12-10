import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'
import type { Activity } from './spending-context'

export function FirstLoad({ activity }: { activity: Activity }) {
  const steps = [
    // Neutral words: plenty of people have no bank connected, only what they add or upload.
    { key: 'syncing', label: messages.shell_first_load_step_gather() },
    { key: 'building', label: messages.shell_first_load_step_unlock() },
  ] as const
  const current = steps.findIndex((step) => step.key === activity)
  return (
    <div className="mx-auto my-auto flex max-w-lg flex-col items-center px-6 py-10 text-center" aria-busy="true">
      <Illustration name="padlock" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-normal text-ink">{messages.shell_first_load_title()}</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        {messages.shell_first_load_body()}
      </p>
      <ol className="mt-6 flex w-full flex-col gap-3 text-left text-sm">
        {steps.map((step, i) => {
          const done = current > i || current === -1
          const active = current === i
          return (
            <li key={step.key} className="flex items-center gap-3">
              <span
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full ${
                  done ? 'bg-success-soft text-success-text' : active ? 'bg-accent-bg text-accent-text' : 'bg-surface text-foreground-muted'
                }`}
              >
                {done ? (
                  <Icon name="check" className="size-4" title={messages.shell_first_load_step_done()} />
                ) : active ? (
                  <Icon name="refresh" className="size-4 animate-spin" title={messages.shell_first_load_step_in_progress()} />
                ) : (
                  <span className="text-xs font-bold">{i + 1}</span>
                )}
              </span>
              <span className={active ? 'font-semibold text-ink' : 'text-foreground-secondary'}>{step.label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
