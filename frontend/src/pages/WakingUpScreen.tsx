import { Link } from 'react-router-dom'
import { ServerLoading } from '../ui/ServerLoading'

/** Shown while the backend wakes up and a Board has no local copy to render. */
export default function WakingUpScreen() {
  return (
    <ServerLoading testId="waking-screen" waitingFor="your Board">
      <Link to="/">Back to Sketchly</Link>
    </ServerLoading>
  )
}
