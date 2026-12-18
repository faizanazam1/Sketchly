import { Link } from 'react-router-dom'
import { Notice } from '../ui/Notice'
import CenteredPage from './CenteredPage'

interface NotFoundPageProps {
  /** Why the Board is gone for this link, when the server said (an expired link, or a deleted Board). */
  readonly explanation?: string
}

export default function NotFoundPage({ explanation }: NotFoundPageProps) {
  return (
    <CenteredPage>
      <h1>This Board doesn&apos;t exist</h1>
      {explanation ? (
        <Notice data-testid="disconnect-notice">{explanation}</Notice>
      ) : (
        <p>Check the link you were given.</p>
      )}
      <p>
        <Link to="/">Back to Sketchly</Link>
      </p>
    </CenteredPage>
  )
}
