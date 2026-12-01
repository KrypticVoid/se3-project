import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useKeyboardInset } from '~/hooks/useKeyboardInset'
import { useSheetDrag } from '~/hooks/useSheetDrag'
import { Icon } from './Icon'
import { resetSheet } from './reset-sheet'

type DialogProps = {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  size?: 'md' | 'wide'
  /** Escape, the backdrop and × ask before throwing the input away. */
  dirty?: boolean
  /** The phone sheet's height: 'fit' grows with its content; 'full' fills the screen, clear of the keyboard. */
  sheet?: 'fit' | 'full'
  /** False for a dialog that must be answered: no ×, and Escape and the backdrop do nothing. */
  dismissible?: boolean
  /** A guided flow: the title shrinks to a context line, and the panel grows downwards from above centre. */
  quiet?: boolean
  /** With `quiet`: what the context line shows instead of the title. */
  context?: ReactNode
}

// --vvh and --kb come from useKeyboardInset; a sheet stops short of the status bar when installed.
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

// Quiet panels on 640px and up: the top edge sits where a 38rem panel would be centred.
const UPPER = 'sm:mt-[var(--dialog-top)] sm:mb-auto sm:max-h-[calc(100dvh_-_var(--dialog-top)_-_0.75rem)]'
const UPPER_COLUMN = 'sm:max-h-[calc(100dvh_-_var(--dialog-top)_-_0.75rem)]'

/** A modal on the native <dialog>, a sheet on phones; `data-autofocus` marks the field to focus. */
export function Dialog({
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
  // With input to keep, a drag settles back and asks first.
  const drag = useSheetDrag(ref, { enabled: dismissible, leave: !dirty, onDismiss: () => requestClose() })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setConfirming(false)
      resetSheet(dialog)
      dialog.showModal()
      // showModal() focuses the first control (the close button); prefer the field marked for it.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  // Where focus was when "Discard what you've entered?" appeared, for "Keep editing".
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
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- backdrop click; Escape is the dialog's own
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClose={() => {
        resetSheet(ref.current)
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
      className={`m-auto w-[calc(100vw-1.5rem)] overflow-hidden rounded-card border border-border-light bg-card p-0 text-foreground shadow-[var(--shadow-pop)] backdrop:bg-overlay max-sm:mx-0 max-sm:mt-auto max-sm:w-full max-sm:max-w-none max-sm:animate-sheet-up max-sm:transition-[height] max-sm:duration-300 max-sm:ease-[cubic-bezier(0.32,0.72,0,1)] max-sm:[interpolate-size:allow-keywords] motion-reduce:transition-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 ${
        quiet ? `${UPPER} max-h-[calc(100dvh-1.5rem)]` : 'max-h-[calc(100dvh-1.5rem)]'
      } ${SHEET[sheet].panel} ${size === 'wide' ? 'max-w-xl' : 'max-w-lg'}`}
    >
      {open && (
        <div className={`flex flex-col ${quiet ? `${UPPER_COLUMN} max-h-[calc(100dvh-1.5rem)]` : 'max-h-[calc(100dvh-1.5rem)]'} ${SHEET[sheet].column}`}>
          {/* Phones drag the sheet down by its handle and heading. */}
          <div {...(dismissible ? drag : {})} className="shrink-0 max-sm:touch-none">
            {dismissible && <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-border sm:hidden" />}
            {quiet ? (
              <div className={`flex shrink-0 items-center justify-between gap-3 px-5 pt-3 sm:px-6 sm:pt-3.5 ${dismissible ? 'max-sm:pt-1.5' : ''}`}>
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
              <div className={`flex shrink-0 items-start justify-between gap-3 border-b border-border-light px-5 py-4 ${dismissible ? 'max-sm:pt-2.5' : ''}`}>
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
          </div>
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
