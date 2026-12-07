import { Select } from '~/components/ui/Select'

/** A set width on large screens, so picking a longer option doesn't move the others. */
export function FilterSelect<T extends string>({
  label,
  width,
  value,
  onChange,
  options,
}: {
  label: string
  width: string
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; label: string }[]
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={onChange}
      options={options}
      className={`min-h-10 py-2 text-sm ${width} ${value ? 'border-accent text-accent-text' : ''}`}
    />
  )
}
