import { Link } from 'react-router-dom'
import CenteredPage from './CenteredPage'

/** Shown instead of a Board when it already has its maximum number of Participants. */
export default function BoardFullScreen() {
  return (
    <CenteredPage>
      <h1 data-testid="board-full">
        This Board is full
      </h1>
      <p>It already has the maximum number of people editing or viewing it. Try again when someone leaves.</p>
      <p>
        <Link to="/">Back to Sketchly</Link>
      </p>
    </CenteredPage>
  )
}
