import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import { ToastContext, type ToastInput } from './toast-context'

type Toast = ToastInput & { id: number }

const DURATION_MS = 10_000
let lastId = 0
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** One toast at a time, announced politely; it waits under the pointer or focus, and Undo answers ⌘Z. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  // Keyed by toast, so a pause can't carry over to the next one.
  const [pausedId, setPausedId] = useState<number | null>(null)
  const paused = toast !== null && pausedId === toast.id
  // So a pause resumes the countdown instead of restarting it.
  const remaining = useRef({ id: 0, ms: 0 })

  const notify = useCallback((next: ToastInput) => setToast({ ...next, id: ++lastId }), [])
  const dismiss = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast || paused) return
    const full = toast.tone === 'error' ? DURATION_MS * 1.5 : DURATION_MS
    const ms = remaining.current.id === toast.id ? remaining.current.ms : full
    const started = Date.now()
    const timer = setTimeout(dismiss, ms)
    return () => {
      clearTimeout(timer)
      remaining.current = { id: toast.id, ms: Math.max(0, ms - (Date.now() - started)) }
    }
  }, [toast, paused, dismiss])

  useEffect(() => {
    const action = toast?.action
    if (!action) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return
      if (target?.closest('input, textarea, select, [role="combobox"], [contenteditable="true"]')) return
      event.preventDefault()
      action.onClick()
      setToast(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toast])

  const value = useMemo(() => ({ notify }), [notify])
  const error = toast?.tone === 'error'

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Phones: above the bottom bar, which grows by the home indicator's inset (viewport-fit=cover). */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 lg:bottom-5"
      >
        {toast && (
          <div
            key={toast.id}
            onPointerEnter={() => setPausedId(toast.id)}
            onPointerLeave={() => setPausedId(null)}
            onFocus={() => setPausedId(toast.id)}
            onBlur={() => setPausedId(null)}
            className={`pointer-events-auto flex max-w-md animate-fade-up items-center gap-3 rounded-control px-4 py-3 text-sm shadow-[var(--shadow-pop)] ${
              error ? 'bg-danger text-white' : 'bg-ink text-card'
            }`}
          >
            <Icon name={error ? 'alert' : 'check'} className="size-4 shrink-0" />
            <p className="min-w-0 flex-1">
              {toast.message}
              {toast.action && <span className="sr-only">. Press {isMac() ? 'Command' : 'Control'} Z to {toast.action.label.toLowerCase()}.</span>}
            </p>
            {toast.action && (
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-1 font-bold text-highlight hover:bg-white/10 dark:text-accent dark:hover:bg-black/10"
                onClick={() => {
                  toast.action?.onClick()
                  setToast(null)
                }}
                title={`${toast.action.label} (${isMac() ? '⌘' : 'Ctrl+'}Z)`}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" onClick={dismiss} className="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss">
              <Icon name="close" className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
