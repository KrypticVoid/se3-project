type SwitchProps = {
  checked: boolean
  onChange: (next: boolean) => void
  /** The id of the visible text that names it (preferred). */
  labelledBy?: string
  /** A name for screen readers when there's no visible label to point at. */
  label?: string
  /** The id of a quieter line that says more. */
  describedBy?: string
  /** 'sm' for choices that sit under a main switch. */
  size?: 'md' | 'sm'
  disabled?: boolean
  id?: string
  className?: string
}

/**
 * An on/off switch: a button with role="switch", so it's announced as
 * "on"/"off" and toggles with Space or Enter. The button is the full 44px
 * tall hit area and the track sits inside it (styles: .switch in app.css).
 * Inside a <label>, the label's text toggles it too; name it with
 * `labelledBy` so only the title is read out, not the whole row.
 */
export function Switch({ checked, onChange, labelledBy, label, describedBy, size = 'md', disabled, id, className = '' }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      aria-describedby={describedBy}
      disabled={disabled}
      data-size={size}
      onClick={() => onChange(!checked)}
      className={`switch ${className}`}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  )
}
