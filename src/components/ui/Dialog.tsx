import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

type DialogProps = {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  /** Panel width. */
  size?: 'md' | 'wide'
  /** When true, Escape, the backdrop and × ask before throwing the input away. */
  dirty?: boolean
}

/**
 * Modal built on the native <dialog>: focus is trapped and restored by the
 * browser, Escape closes it, and a click that starts and ends on the backdrop
 * closes it too (dragging out of a field doesn't). The panel never outgrows the
 * viewport; its body scrolls inside it. On phones it's a sheet across the
 * bottom of the screen, where the thumb already is. Mark the field that should
 * take focus on open with `data-autofocus`.
 */
export default function Dialog({ open, onClose, title, description, children, size = 'md', dirty = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  const [confirming, setConfirming] = useState(false)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setConfirming(false)
      dialog.showModal()
      // showModal() focuses the first focusable control (the close button); prefer the field marked for it.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const requestClose = () => (dirty ? setConfirming(true) : onClose())

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClose={onClose}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === ref.current
      }}
      onClick={(event) => {
        if (event.target === ref.current && pressedBackdrop.current) requestClose()
        pressedBackdrop.current = false
      }}
      className={`m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] overflow-hidden rounded-card border border-border-light bg-card p-0 text-foreground shadow-[var(--shadow-pop)] backdrop:bg-overlay max-sm:mx-0 max-sm:mt-auto max-sm:mb-0 max-sm:max-h-[calc(100dvh-2.5rem)] max-sm:w-full max-sm:max-w-none max-sm:animate-sheet-up max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 ${
        size === 'wide' ? 'max-w-xl' : 'max-w-lg'
      }`}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col max-sm:max-h-[calc(100dvh-2.5rem)]">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-light px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-lg font-bold text-ink">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-0.5 text-sm text-foreground-secondary">
                  {description}
                </p>
              )}
            </div>
            <button type="button" onClick={requestClose} className="btn btn-ghost -mr-2 size-9 min-h-9 p-0" aria-label="Close">
              <Icon name="close" className="size-5" />
            </button>
          </div>
          {confirming && (
            <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-warning/40 bg-warning-soft px-5 py-2.5 text-sm text-warning-text">
              <span className="mr-auto font-semibold">Discard what you’ve entered?</span>
              <button type="button" onClick={onClose} className="btn btn-danger min-h-8 px-3 text-xs">
                Discard
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs" autoFocus>
                Keep editing
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  )
}

/** Scrolling body + fixed footer for forms inside a Dialog. */
export function DialogBody({ children }: { children: ReactNode }) {
  return <div className="scroll-area min-h-0 flex-1 px-5 py-4">{children}</div>
}

export function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-light bg-card px-5 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {children}
    </div>
  )
}
