import { createFileRoute, redirect } from "@tanstack/react-router";

// The profile moved inside the app shell. Keep old links working.
export const Route = createFileRoute("/account")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/profile", replace: true });
  },
});
