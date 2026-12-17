/** Shown while the backend wakes up and a Board has no local copy to render. */
export default function WakingUpScreen() {
  return (
    <main>
      <p role="status" data-testid="waking-screen">
        Waking up the server...
      </p>
    </main>
  )
}
