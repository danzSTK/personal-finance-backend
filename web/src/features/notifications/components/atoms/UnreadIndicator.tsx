import { cn } from '@/shared/lib/utils'
import { formatUnreadBadgeCount } from '../../utils/changelog.utils'

interface UnreadIndicatorProps {
  variant: 'dot' | 'count' | 'pill'
  count?: number
  label?: string
  className?: string
}

export const UnreadIndicator = ({
  variant,
  count = 0,
  label = 'Novo',
  className,
}: UnreadIndicatorProps) => {
  if (variant === 'dot') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-primary ring-2 ring-card',
          className
        )}
      />
    )
  }

  if (variant === 'count') {
    if (count <= 0) {
      return null
    }

    return (
      <span
        aria-hidden="true"
        className={cn(
          'numeric inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none text-primary-foreground',
          className
        )}
      >
        {formatUnreadBadgeCount(count)}
      </span>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-primary"
      />
      <span>{label}</span>
    </span>
  )
}
