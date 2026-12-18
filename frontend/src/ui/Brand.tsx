import { PenLine } from 'lucide-react'
import './Brand.css'

interface BrandProps {
  /** `large` is the home page's version: a bigger mark and a display-size name. */
  readonly size?: 'small' | 'large'
}

/** The Sketchly mark (a pen on an accent tile) and the wordmark. The caller decides what wraps it. */
export function Brand({ size = 'small' }: BrandProps) {
  return (
    <span className={`brand brand--${size}`}>
      <span className="brand__mark" aria-hidden="true">
        <PenLine size={size === 'large' ? 26 : 16} strokeWidth={2.25} />
      </span>
      <span className="brand__name">Sketchly</span>
    </span>
  )
}
