type SwitchProps = {
  checked: boolean
  onChange: (next: boolean) => void
  /** The id of the visible text that names it (preferred over `label`). */
  labelledBy?: string
  label?: string
  describedBy?: string
  /** 'sm' for choices under a main switch. */
  size?: 'md' | 'sm'
  disabled?: boolean
  id?: string
  className?: string
}

/** An on/off switch; inside a <label>, name it with `labelledBy` so only the title is read out. */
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
