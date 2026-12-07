// In its own module, so hot-reloading the provider never re-creates the context object.
import { createContext } from 'react'

export type ToastInput = {
  message: string
  tone?: 'success' | 'error'
  action?: { label: string; onClick: () => void }
}

export type ToastContextValue = { notify: (toast: ToastInput) => void }

export const ToastContext = createContext<ToastContextValue | null>(null)
