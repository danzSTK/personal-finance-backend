import {
  cloneElement,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/shared/components/ui/sheet'
import { useIsMobile } from '@/shared/hooks/use-mobile'
import { cn } from '@/shared/lib/utils'

export type ResponsiveActionMenuItem =
  | {
      type?: 'action'
      key: string
      label: string
      icon?: ReactNode
      hint?: string
      disabled?: boolean
      variant?: 'default' | 'destructive'
      title?: string
      onSelect: () => void
    }
  | {
      type: 'link'
      key: string
      label: string
      icon?: ReactNode
      hint?: string
      disabled?: boolean
      to: string
    }
  | {
      type: 'checkbox'
      key: string
      label: string
      icon?: ReactNode
      hint?: string
      checked: boolean
      disabled?: boolean
      onCheckedChange: (checked: boolean) => void
    }
  | {
      type: 'notice'
      key: string
      content: ReactNode
    }
  | {
      type: 'separator'
      key: string
    }

export interface ResponsiveActionMenuProps {
  /** Trigger element (typically an icon Button). */
  trigger: ReactElement<{
    onClick?: (event: MouseEvent<HTMLElement>) => void
  }>
  /** Sheet title on mobile and fallback DropdownMenuLabel on desktop. */
  title: string
  /** Optional desktop DropdownMenuLabel (defaults to `title`). */
  menuLabel?: string
  /** Optional subtitle shown in the mobile bottom sheet header. */
  description?: string
  /** Ordered list of actions, links, checkboxes, notices, and separators. */
  items: readonly ResponsiveActionMenuItem[]
  /** Dropdown alignment on desktop. */
  align?: 'start' | 'center' | 'end'
  /** Optional desktop DropdownMenuContent width/styling classes. */
  contentClassName?: string
  /** Stops click propagation so triggers inside clickable cards/rows do not fire parent handlers. */
  stopPropagation?: boolean
}

type NonSeparatorItem = Exclude<ResponsiveActionMenuItem, { type: 'separator' }>

const groupMobileItems = (
  items: readonly ResponsiveActionMenuItem[]
): NonSeparatorItem[][] => {
  const groups: NonSeparatorItem[][] = []
  let current: NonSeparatorItem[] = []

  for (const item of items) {
    if (item.type === 'separator') {
      if (current.length > 0) {
        groups.push(current)
        current = []
      }
      continue
    }

    current.push(item)
  }

  if (current.length > 0) {
    groups.push(current)
  }

  return groups
}

/**
 * Standard Danfy responsive options menu:
 * - Mobile (`< 768px`): bottom Sheet (`side="bottom"`) with grouped touch-friendly rows.
 * - Desktop (`>= 768px`): Radix DropdownMenu anchored to the trigger.
 */
export function ResponsiveActionMenu({
  trigger,
  title,
  menuLabel,
  description = 'Escolha uma opção para continuar.',
  items,
  align = 'end',
  contentClassName,
  stopPropagation = false,
}: ResponsiveActionMenuProps) {
  const isMobile = useIsMobile()
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleStopPropagation = (event: MouseEvent<HTMLElement>) => {
    if (stopPropagation) {
      event.stopPropagation()
    }
  }

  if (isMobile) {
    const mobileGroups = groupMobileItems(items)
    const mobileTrigger = cloneElement(trigger, {
      onClick: (event: MouseEvent<HTMLElement>) => {
        if (stopPropagation) {
          event.stopPropagation()
        }
        trigger.props.onClick?.(event)
        setMobileOpen(true)
      },
    })

    return (
      <>
        {mobileTrigger}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="bottom"
            onClick={handleStopPropagation}
            className="max-h-[82dvh] overflow-y-auto rounded-t-3xl border-border bg-card px-4 pt-5 pb-[max(env(safe-area-inset-bottom),1rem)] text-foreground"
          >
            <SheetHeader className="p-0 pr-8 text-left">
              <SheetTitle className="truncate text-foreground">
                {title}
              </SheetTitle>
              {description ? (
                <SheetDescription className="text-muted-foreground">
                  {description}
                </SheetDescription>
              ) : null}
            </SheetHeader>

            <div className="mt-4 space-y-3">
              {mobileGroups.map((group, groupIndex) => (
                <div
                  key={group[0]?.key ?? `group-${groupIndex}`}
                  className="overflow-hidden rounded-2xl border border-border bg-background divide-y divide-border"
                >
                  {group.map((item) => {
                    if (item.type === 'notice') {
                      return (
                        <div
                          key={item.key}
                          className="bg-state-info/10 px-4 py-3 text-xs leading-5 text-foreground"
                        >
                          {item.content}
                        </div>
                      )
                    }

                    if (item.type === 'link') {
                      return (
                        <Link
                          key={item.key}
                          to={item.to}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            'flex min-h-12 w-full items-center gap-3 px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-accent/60',
                            item.disabled && 'pointer-events-none opacity-50'
                          )}
                        >
                          {item.icon ? (
                            <span
                              className="shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            >
                              {item.icon}
                            </span>
                          ) : null}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{item.label}</span>
                            {item.hint ? (
                              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                                {item.hint}
                              </span>
                            ) : null}
                          </span>
                        </Link>
                      )
                    }

                    if (item.type === 'checkbox') {
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={item.checked}
                          disabled={item.disabled}
                          onClick={() => {
                            setMobileOpen(false)
                            item.onCheckedChange(!item.checked)
                          }}
                          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            {item.icon ? (
                              <span
                                className="shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              >
                                {item.icon}
                              </span>
                            ) : null}
                            <span className="min-w-0">
                              <span className="block truncate">
                                {item.label}
                              </span>
                              {item.hint ? (
                                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                                  {item.hint}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'inline-flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                              item.checked
                                ? 'border-primary bg-primary/15 text-primary'
                                : 'border-border bg-secondary text-transparent'
                            )}
                          >
                            <Check className="size-3.5" />
                          </span>
                        </button>
                      )
                    }

                    const isDestructive = item.variant === 'destructive'

                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={item.disabled}
                        title={item.title}
                        onClick={() => {
                          setMobileOpen(false)
                          item.onSelect()
                        }}
                        className={cn(
                          'flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                          isDestructive
                            ? 'text-destructive hover:bg-destructive/10'
                            : 'text-foreground hover:bg-accent/60'
                        )}
                      >
                        {item.icon ? (
                          <span
                            className={cn(
                              'shrink-0',
                              isDestructive
                                ? 'text-destructive'
                                : 'text-muted-foreground'
                            )}
                            aria-hidden="true"
                          >
                            {item.icon}
                          </span>
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{item.label}</span>
                          {item.hint ? (
                            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                              {item.hint}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      </>
    )
  }

  const desktopLabel = menuLabel ?? title

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        onClick={handleStopPropagation}
        className={cn(
          'w-60 rounded-2xl border-border bg-card p-2 text-foreground',
          contentClassName
        )}
      >
        {desktopLabel ? (
          <>
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {desktopLabel}
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-border" />
          </>
        ) : null}

        {items.map((item) => {
          if (item.type === 'separator') {
            return (
              <DropdownMenuSeparator key={item.key} className="bg-border" />
            )
          }

          if (item.type === 'notice') {
            return (
              <DropdownMenuLabel
                key={item.key}
                className="whitespace-normal rounded-xl bg-state-info/10 text-xs font-normal leading-5 text-foreground"
              >
                {item.content}
              </DropdownMenuLabel>
            )
          }

          if (item.type === 'link') {
            return (
              <DropdownMenuItem
                key={item.key}
                asChild
                disabled={item.disabled}
                className="cursor-pointer rounded-xl focus:bg-accent focus:text-foreground"
              >
                <Link to={item.to}>
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              </DropdownMenuItem>
            )
          }

          if (item.type === 'checkbox') {
            return (
              <DropdownMenuCheckboxItem
                key={item.key}
                checked={item.checked}
                disabled={item.disabled}
                className="rounded-xl focus:bg-accent focus:text-foreground"
                onCheckedChange={(checked) =>
                  item.onCheckedChange(checked === true)
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </DropdownMenuCheckboxItem>
            )
          }

          const isDestructive = item.variant === 'destructive'

          return (
            <DropdownMenuItem
              key={item.key}
              variant={isDestructive ? 'destructive' : 'default'}
              disabled={item.disabled}
              title={item.title}
              className={cn(
                'rounded-xl',
                item.hint && 'flex-col items-start gap-0.5',
                isDestructive
                  ? 'text-destructive focus:bg-destructive/10 focus:text-destructive'
                  : 'focus:bg-accent focus:text-foreground'
              )}
              onSelect={item.onSelect}
            >
              {item.hint ? (
                <>
                  <span className="flex items-center gap-2">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <span className="pl-6 text-[11px] leading-4 text-muted-foreground">
                    {item.hint}
                  </span>
                </>
              ) : (
                <>
                  {item.icon}
                  <span>{item.label}</span>
                </>
              )}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
