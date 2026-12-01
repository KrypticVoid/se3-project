import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useKeyboardInset } from '~/hooks/useKeyboardInset'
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
  /**
   * The phone sheet's height: 'fit' grows with its content (the default);
   * 'full' fills the screen and stays clear of the on-screen keyboard, so a
   * flow that changes height step by step keeps its footer in one place.
   */
  sheet?: 'fit' | 'full'
  /**
   * False for a dialog the person has to answer (a recovery code to confirm):
   * no ×, and Escape and the backdrop do nothing. `open` alone closes it.
   */
  dismissible?: boolean
  /**
   * A guided flow whose question is the heading (the add flow): the title
   * shrinks to a small context line beside ×, with no rule under it, and the
   * panel opens a little above the middle and grows downwards (on screens
   * 640px and wider), so the question stays put while the height changes.
   */
  quiet?: boolean
  /** With `quiet`: what the context line shows instead of the title (the title still names the dialog). */
  context?: ReactNode
}

/**
 * Phone sheet sizing (below 640px). `--vvh` and `--kb` come from useKeyboardInset. A sheet stops
 * short of the top, and of the status bar when the app runs installed (viewport-fit=cover).
 */
const SHEET = {
  fit: {
    panel: 'max-sm:mb-0 max-sm:max-h-[calc(100dvh-max(2.5rem,env(safe-area-inset-top)+0.75rem))]',
    column: 'max-sm:max-h-[calc(100dvh-max(2.5rem,env(safe-area-inset-top)+0.75rem))]',
  },
  full: {
    panel: 'max-sm:mb-[var(--kb,0px)] max-sm:h-[calc(var(--vvh,100dvh)-env(safe-area-inset-top)-0.75rem)] max-sm:max-h-none',
    column: 'max-sm:h-full max-sm:max-h-none',
  },
}

/**
 * `quiet` panels on 640px and wider: the top edge sits where a 38rem panel
 * would be centred (never closer than 0.75rem to the top), and the panel may
 * grow down to 0.75rem above the bottom. `--dialog-top` is set on the dialog.
 */
const UPPER = 'sm:mt-[var(--dialog-top)] sm:mb-auto sm:max-h-[calc(100dvh_-_var(--dialog-top)_-_0.75rem)]'
const UPPER_COLUMN = 'sm:max-h-[calc(100dvh_-_var(--dialog-top)_-_0.75rem)]'

/**
 * Modal built on the native <dialog>: focus is trapped and restored by the
 * browser, Escape closes it, and a click that starts and ends on the backdrop
 * closes it too (dragging out of a field doesn't). The panel never outgrows the
 * viewport; its body scrolls inside it. On phones it's a sheet across the
 * bottom of the screen, where the thumb already is. Mark the field that should
 * take focus on open with `data-autofocus`.
 */
export default function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
  dirty = false,
  sheet = 'fit',
  dismissible = true,
  quiet = false,
  context,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  const [confirming, setConfirming] = useState(false)
  const titleId = useId()
  const descriptionId = useId()
  useKeyboardInset(ref, open && sheet === 'full')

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

  // Where focus was when "Discard what you've entered?" appeared, to go back to on "Keep editing".
  const returnTo = useRef<HTMLElement | null>(null)
  const requestClose = () => {
    if (!dismissible) return
    if (dirty) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setConfirming(true)
    } else onClose()
  }
  const keepEditing = () => {
    setConfirming(false)
    const dialog = ref.current
    const back = returnTo.current?.isConnected ? returnTo.current : dialog?.querySelector<HTMLElement>('[data-step-focus], [data-autofocus]')
    requestAnimationFrame(() => back?.focus())
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClose={() => {
        if (dismissible) return onClose()
        // The browser can close a modal on a repeated Escape whatever the page says: open it again.
        if (open && ref.current && !ref.current.open) ref.current.showModal()
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === ref.current
      }}
      onClick={(event) => {
        if (event.target === ref.current && pressedBackdrop.current) requestClose()
        pressedBackdrop.current = false
      }}
      style={quiet ? ({ '--dialog-top': 'max(0.75rem, calc(50dvh - 19rem))' } as CSSProperties) : undefined}
      className={`m-auto w-[calc(100vw-1.5rem)] overflow-hidden rounded-card border border-border-light bg-card p-0 text-foreground shadow-[var(--shadow-pop)] backdrop:bg-overlay max-sm:mx-0 max-sm:mt-auto max-sm:w-full max-sm:max-w-none max-sm:animate-sheet-up max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 ${
        quiet ? `${UPPER} max-h-[calc(100dvh-1.5rem)]` : 'max-h-[calc(100dvh-1.5rem)]'
      } ${SHEET[sheet].panel} ${size === 'wide' ? 'max-w-xl' : 'max-w-lg'}`}
    >
      {open && (
        <div className={`flex flex-col ${quiet ? `${UPPER_COLUMN} max-h-[calc(100dvh-1.5rem)]` : 'max-h-[calc(100dvh-1.5rem)]'} ${SHEET[sheet].column}`}>
          {quiet ? (
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3 sm:px-6 sm:pt-3.5">
              <h2 id={titleId} className={context ? 'sr-only' : 'min-w-0 truncate text-sm font-normal text-foreground-muted'}>
                {title}
              </h2>
              {context && (
                <p aria-hidden="true" className="min-w-0 truncate text-sm text-foreground-muted">
                  {context}
                </p>
              )}
              {dismissible && (
                <button type="button" onClick={requestClose} className="btn btn-ghost -mr-2 ml-auto size-9 min-h-9 shrink-0 p-0" aria-label="Close">
                  <Icon name="close" className="size-[1.125rem]" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-light px-5 py-4">
              <div className="min-w-0">
                <h2 id={titleId} className="font-display text-lg font-medium text-ink">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="mt-0.5 text-sm text-foreground-secondary">
                    {description}
                  </p>
                )}
              </div>
              {dismissible && (
                <button type="button" onClick={requestClose} className="btn btn-ghost -mr-2 size-9 min-h-9 p-0" aria-label="Close">
                  <Icon name="close" className="size-5" />
                </button>
              )}
            </div>
          )}
          {confirming && (
            <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-warning/40 bg-warning-soft px-5 py-2.5 text-sm text-warning-text">
              <span className={`mr-auto ${quiet ? 'font-medium' : 'font-semibold'}`}>Discard what you’ve entered?</span>
              <button type="button" onClick={onClose} className="btn btn-danger min-h-8 px-3 text-xs">
                Discard
              </button>
              <button type="button" onClick={keepEditing} className="btn btn-ghost min-h-8 px-3 text-xs" autoFocus>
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
