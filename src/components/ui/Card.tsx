import type { ReactNode } from 'react'

type CardProps = {
  children: ReactNode
  className?: string
  /** The heading's id: renders a <section> labelled by it. */
  labelledBy?: string
  /** No inner padding, for content that runs edge to edge. */
  flush?: boolean
}

export function Card({ children, className = '', labelledBy, flush = false }: CardProps) {
  const classes = `card ${flush ? '' : 'p-5 sm:p-6'} ${className}`
  return labelledBy ? (
    <section aria-labelledby={labelledBy} className={classes}>
      {children}
    </section>
  ) : (
    <div className={classes}>{children}</div>
  )
}
