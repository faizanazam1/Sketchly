import { Link } from 'react-router-dom'
import CenteredPage from './CenteredPage'

/** Shown while the backend wakes up and a Board has no local copy to render. */
export default function WakingUpScreen() {
  return (
    <CenteredPage>
      <p role="status" data-testid="waking-screen" className="centered-page__title">
        Waking up the server...
      </p>
      <p>The Board opens as soon as the server answers, usually within a few seconds.</p>
      <p>
        <Link to="/">Back to Sketchly</Link>
      </p>
    </CenteredPage>
  )
}
