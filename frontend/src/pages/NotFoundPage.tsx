import { Link } from 'react-router-dom'

interface NotFoundPageProps {
  /** Why the Board is gone for this link, when the server said (an expired link, or a deleted Board). */
  readonly explanation?: string
}

export default function NotFoundPage({ explanation }: NotFoundPageProps) {
  return (
    <main>
      <h1>This Board doesn&apos;t exist</h1>
      {explanation && <p data-testid="disconnect-notice">{explanation}</p>}
      <p>
        <Link to="/">Back to Sketchly</Link>
      </p>
    </main>
  )
}
