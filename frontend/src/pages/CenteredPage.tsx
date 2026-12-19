import type { ReactNode } from 'react'
import { Brand } from '../ui/Brand'
import './CenteredPage.css'

interface CenteredPageProps {
  /** The wordmark above the card. Defaults to "Sketchly" as plain text. */
  readonly wordmark?: ReactNode
  readonly children: ReactNode
}

/** The layout for the pages outside a Board: a wordmark over a narrow card, centred on the page background. */
export default function CenteredPage({ wordmark = (
    <p className="centered-page__brand">
      <Brand />
    </p>
  ), children }: CenteredPageProps) {
  return (
    <main className="centered-page">
      <div className="centered-page__column">
        {wordmark}
        <div className="centered-page__card">{children}</div>
      </div>
    </main>
  )
}
