import { createFileRoute, redirect } from '@tanstack/react-router'

// The profile moved inside the app shell; old links keep working.
export const Route = createFileRoute('/account')({
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/profile', replace: true })
  },
})
