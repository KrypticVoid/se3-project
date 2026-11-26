import type { ReactNode } from 'react'

type CardProps = {
  children: ReactNode
  className?: string
  /** Renders as a <section> labelled by its heading when given the heading's id. */
  labelledBy?: string
  /** No inner padding, for cards whose sections and tables run edge to edge. */
  flush?: boolean
}

/** Hairline surface on the theme's card and elevation tokens. */
export default function Card({ children, className = '', labelledBy, flush = false }: CardProps) {
  const classes = `card ${flush ? '' : 'p-5 sm:p-6'} ${className}`
  return labelledBy ? (
    <section aria-labelledby={labelledBy} className={classes}>
      {children}
    </section>
  ) : (
    <div className={classes}>{children}</div>
  )
}
