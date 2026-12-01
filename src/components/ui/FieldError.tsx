/** A field's problem, under it. `alert` announces it, for a group of choices with no field to focus. */
export function FieldError({ id, message, alert = false }: { id: string; message?: string; alert?: boolean }) {
  if (!message) return null
  return (
    <p id={id} role={alert ? 'alert' : undefined} className="mt-1.5 text-sm text-danger-text">
      {message}
    </p>
  )
}
