import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <main>
      <h1>This Board doesn&apos;t exist</h1>
      <p>
        <Link to="/">Back to Sketchly</Link>
      </p>
    </main>
  )
}
