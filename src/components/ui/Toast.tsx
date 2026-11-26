import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

type ToastInput = {
  message: string
  tone?: 'success' | 'error'
  action?: { label: string; onClick: () => void }
}
type Toast = ToastInput & { id: number }
type ToastContextValue = { notify: (toast: ToastInput) => void }

const ToastContext = createContext<ToastContextValue | null>(null)

const DURATION_MS = 10_000
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * One toast at a time, bottom centre, announced politely. It waits while the
 * pointer or focus is on it, and its action (Undo) also answers ⌘Z / Ctrl+Z,
 * so keyboard users never have to race a timer to reach it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const [paused, setPaused] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const notify = useCallback((next: ToastInput) => setToast({ ...next, id: Date.now() }), [])
  const dismiss = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast || paused) return
    timer.current = setTimeout(dismiss, toast.tone === 'error' ? DURATION_MS * 1.5 : DURATION_MS)
    return () => clearTimeout(timer.current)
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
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 lg:bottom-5">
        {toast && (
          <div
            key={toast.id}
            onPointerEnter={() => setPaused(true)}
            onPointerLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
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

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside <ToastProvider>')
  return context
}

/** Run an async action and report failure as an error toast instead of failing silently. */
export function useSafeAction() {
  const { notify } = useToast()
  return useCallback(
    async (task: () => Promise<unknown>, failure = 'That didn’t save. Please try again.') => {
      try {
        await task()
        return true
      } catch (error) {
        notify({ tone: 'error', message: error instanceof Error && error.message ? error.message : failure })
        return false
      }
    },
    [notify],
  )
}
