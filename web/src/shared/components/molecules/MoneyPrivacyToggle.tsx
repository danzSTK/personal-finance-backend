import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { useMoneyPrivacy } from '@/shared/hooks/useMoneyPrivacy'
import { cn } from '@/shared/lib/utils'

export interface MoneyPrivacyToggleProps {
  variant?: 'icon' | 'sidebar'
  isCollapsed?: boolean
  size?: 'sm' | 'default'
  className?: string
}

/**
 * Quick 1-click control to toggle device-local monetary value privacy.
 */
export function MoneyPrivacyToggle({
  variant = 'icon',
  isCollapsed = false,
  size = 'default',
  className,
}: MoneyPrivacyToggleProps) {
  const { isHidden, toggleHidden } = useMoneyPrivacy()

  const Icon = isHidden ? EyeOff : Eye
  const label = isHidden ? 'Mostrar valores' : 'Ocultar valores'
  const ariaLabel = isHidden
    ? 'Mostrar valores monetários'
    : 'Ocultar valores monetários'

  if (variant === 'sidebar') {
    return (
      <Button
        type="button"
        variant="ghost"
        onClick={toggleHidden}
        aria-pressed={isHidden}
        aria-label={ariaLabel}
        title={isCollapsed ? label : undefined}
        className={cn(
          'h-auto w-full rounded-xl border transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
          isHidden
            ? 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary'
            : 'border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-secondary hover:text-foreground',
          isCollapsed
            ? 'justify-center px-2 py-3'
            : 'justify-between px-3 py-2 text-left',
          className
        )}
      >
        {isCollapsed ? (
          <span className="relative inline-flex items-center justify-center">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {isHidden ? (
              <span
                className="absolute -top-1.5 -right-1.5 h-2 w-2 rounded-full bg-primary"
                aria-hidden="true"
              />
            ) : null}
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-2 text-sm font-medium">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </span>
            {isHidden ? (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-primary"
                aria-hidden="true"
              />
            ) : null}
          </>
        )}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleHidden}
      aria-pressed={isHidden}
      aria-label={ariaLabel}
      title={label}
      className={cn(
        'rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        size === 'sm' ? 'h-9 w-9' : 'h-10 w-10',
        isHidden
          ? 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary'
          : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
        className
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  )
}
