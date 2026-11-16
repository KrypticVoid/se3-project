import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <main>
      <h1>ORORA Bank — Branch Locator</h1>
      <p>Find a branch near you.</p>
      <Link to="/branches">Browse branches</Link>
    </main>
  )
}
