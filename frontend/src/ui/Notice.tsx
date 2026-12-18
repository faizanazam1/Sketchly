import type { HTMLAttributes, ReactNode } from 'react'
import { Info, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import './Notice.css'

export type NoticeVariant = 'info' | 'warning' | 'danger'

const DEFAULT_ICON: Record<NoticeVariant, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  danger: OctagonAlert,
}

interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, 'role'> {
  readonly variant?: NoticeVariant
  /** `alert` for something that just happened to this tab, `status` for a state that stays true. */
  readonly role?: 'alert' | 'status'
  /** Replaces the icon the variant brings, for example a lock for a locked Board. */
  readonly icon?: LucideIcon
  /** Small buttons, placed on the right of the message (under it on a phone). */
  readonly actions?: ReactNode
  readonly children: ReactNode
}

/** One inline message for the Board page and the pages around it: a tinted box, an icon, the message and its actions. */
export function Notice({
  variant = 'info',
  role,
  icon,
  actions,
  className,
  children,
  ...rest
}: NoticeProps) {
  const Icon = icon ?? DEFAULT_ICON[variant]
  const classes = ['notice', `notice--${variant}`, className].filter(Boolean).join(' ')
  return (
    <div role={role} className={classes} {...rest}>
      <Icon className="notice__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
      <div className="notice__body">
        <div className="notice__message">{children}</div>
        {actions && <div className="notice__actions">{actions}</div>}
      </div>
    </div>
  )
}
