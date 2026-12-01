import type { CourseMarkId } from './goal-course'

/** A mark's small likeness in the tooltip, drawn exactly like it is on the course. */
export function CourseMarkSwatch({ mark }: { mark: CourseMarkId }) {
  const line = (stroke: string, dashed: boolean, opacity = 1) => (
    <line x1={1} x2={17} y1={6} y2={6} stroke={stroke} strokeOpacity={opacity} strokeWidth={2} strokeLinecap={dashed ? 'butt' : 'round'} strokeDasharray={dashed ? '6 4' : undefined} />
  )
  return (
    <svg width={18} height={12} viewBox="0 0 18 12" className="shrink-0 overflow-visible" aria-hidden="true">
      {mark === 'since' && line('var(--color-chart-line)', false)}
      {mark === 'pace' && line('var(--color-chart-line)', true, 0.55)}
      {mark === 'late' && line('var(--color-warning)', true)}
      {mark === 'today' && <circle cx={9} cy={6} r={4} fill="var(--color-chart-line)" stroke="var(--color-card)" strokeWidth={1.5} />}
      {mark === 'due' && <circle cx={9} cy={6} r={4.5} fill="var(--color-card)" stroke="var(--color-foreground-secondary)" strokeWidth={1.5} />}
      {mark === 'finish' && (
        <path d="M6 11.5V0.5H14L12.4 3.4L14 6.3H6" fill="var(--color-card)" stroke="var(--color-chart-line)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      )}
    </svg>
  )
}
