/** Shown instead of a Board when it already has its maximum number of Participants. */
export default function BoardFullScreen() {
  return (
    <main>
      <h1 data-testid="board-full">This Board is full</h1>
      <p>It already has the maximum number of people editing or viewing it. Try again when someone leaves.</p>
    </main>
  )
}
