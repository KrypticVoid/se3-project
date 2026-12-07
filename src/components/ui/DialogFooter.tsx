import type { ReactNode } from 'react'

export function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-light bg-card px-5 py-3 max-sm:pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-var(--kb,0px)))]">
      {children}
    </div>
  )
}
