// Only the context lives here. Editing the provider's file during development
// hot-reloads that file, and a context created there would be re-created with
// it, leaving components that already re-rendered looking for a provider that
// isn't on the page. In its own module the context object never changes.
import { createContext } from 'react'

export type ToastInput = {
  message: string
  tone?: 'success' | 'error'
  action?: { label: string; onClick: () => void }
}

export type ToastContextValue = { notify: (toast: ToastInput) => void }

export const ToastContext = createContext<ToastContextValue | null>(null)
