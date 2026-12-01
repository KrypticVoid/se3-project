import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Illustration } from '~/components/ui/Illustration'

export function DashboardError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="flex h-dvh items-center justify-center p-4">
      <div role="alert" className="card flex max-w-md flex-col items-center px-6 py-10 text-center">
        <Illustration name="compass" className="w-28" />
        <h1 className="mt-3 font-display text-xl font-bold text-ink">Something went wrong</h1>
        <p className="mt-1 text-sm text-foreground-secondary">
          This page hit an error. Your data is safe on this device. Try again, or reload the page.
        </p>
        <button
          type="button"
          className="btn btn-primary mt-5 px-5"
          onClick={() => {
            reset()
            void router.invalidate()
          }}
        >
          Try again
        </button>
      </div>
    </div>
  )
}
