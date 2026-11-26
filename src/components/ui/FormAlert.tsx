/** Form-level error message, announced to screen readers when it appears. */
export default function FormAlert({ message }: { message: string | null }) {
  return (
    <div role="alert" aria-live="assertive">
      {message && (
        <p className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-text">
          {message}
        </p>
      )}
    </div>
  )
}
