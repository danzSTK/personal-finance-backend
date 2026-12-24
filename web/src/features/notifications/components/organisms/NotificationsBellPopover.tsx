import { useState } from 'react'
import { ArrowRight, Bell, CheckCheck, Loader2 } from 'lucide-react'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { Button } from '@/shared/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/components/ui/popover'
import { resolveApiError } from '@/shared/errors'
import { cn } from '@/shared/lib/utils'
import {
  NOTIFICATIONS_POPOVER_SUMMARY_LIMIT,
  NOTIFICATIONS_ROUTE,
} from '../../constants/notifications.constants'
import type { ChangelogRelease } from '../../types/notifications.types'
import { isReleaseUnread } from '../../utils/changelog.utils'
import { buildNotificationsReleaseRoute } from '../../utils/notificationsUrl.utils'
import { UnreadIndicator } from '../atoms/UnreadIndicator'
import { NotificationSummaryItem } from '../molecules/NotificationSummaryItem'

interface NotificationsBellPopoverProps {
  releases: readonly ChangelogRelease[]
  cutoffMs: number | null
  unreadCount: number
  isActive: boolean
  isCollapsed: boolean
  canMarkSeen: boolean
  isMarkingSeen: boolean
  markSeenError: unknown
  onMarkAllSeen: () => void
  onNavigate: (route: string) => void
}

export const NotificationsBellPopover = ({
  releases,
  cutoffMs,
  unreadCount,
  isActive,
  isCollapsed,
  canMarkSeen,
  isMarkingSeen,
  markSeenError,
  onMarkAllSeen,
  onNavigate,
}: NotificationsBellPopoverProps) => {
  const [open, setOpen] = useState(false)

  const summaryReleases = releases.slice(0, NOTIFICATIONS_POPOVER_SUMMARY_LIMIT)
  const resolvedError = markSeenError
    ? resolveApiError(markSeenError, 'user.changelog.seen')
    : null

  const triggerAriaLabel =
    unreadCount > 0
      ? `Notificações (${unreadCount} ${unreadCount === 1 ? 'nova' : 'novas'})`
      : 'Notificações'

  const handleSelectRelease = (releaseId: string) => {
    setOpen(false)
    onNavigate(buildNotificationsReleaseRoute(releaseId))
  }

  const handleViewAll = () => {
    setOpen(false)
    onNavigate(NOTIFICATIONS_ROUTE)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'relative w-full rounded-xl border transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
            isActive || open
              ? 'border-primary/40 bg-primary/15 text-foreground'
              : 'border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-secondary hover:text-foreground',
            isCollapsed
              ? 'flex items-center justify-center px-2 py-3'
              : 'px-3 py-2 text-left'
          )}
          title={isCollapsed ? triggerAriaLabel : undefined}
          aria-label={triggerAriaLabel}
        >
          {isCollapsed ? (
            <span className="relative inline-flex items-center justify-center">
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 ? (
                <UnreadIndicator
                  variant="dot"
                  className="absolute -top-1.5 -right-1.5"
                />
              ) : null}
            </span>
          ) : (
            <>
              <span className="flex items-center justify-between gap-2 text-sm font-medium">
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Notificações</span>
                </span>
                {unreadCount > 0 ? (
                  <UnreadIndicator variant="count" count={unreadCount} />
                ) : null}
              </span>
              <p
                className={cn(
                  'mt-1 text-xs',
                  isActive || open ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                {unreadCount > 0
                  ? `${unreadCount} ${unreadCount === 1 ? 'novidade não lida' : 'novidades não lidas'}`
                  : 'Novidades e avisos'}
              </p>
            </>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        side="right"
        align="end"
        sideOffset={12}
        className="w-96 max-w-[calc(100vw-2rem)] gap-3 rounded-2xl border border-border bg-card p-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Notificações
            </h2>
            {unreadCount > 0 ? (
              <UnreadIndicator variant="count" count={unreadCount} />
            ) : null}
          </div>

          {unreadCount > 0 && canMarkSeen ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isMarkingSeen}
              onClick={onMarkAllSeen}
              className="h-8 rounded-lg px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
            >
              {isMarkingSeen ? (
                <Loader2
                  className="mr-1.5 h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <CheckCheck
                  className="mr-1.5 h-3.5 w-3.5"
                  aria-hidden="true"
                />
              )}
              <span>Marcar tudo como lido</span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tudo em dia</span>
            </span>
          )}
        </div>

        {resolvedError ? (
          <ApiErrorAlert
            error={resolvedError}
            onRetry={canMarkSeen ? onMarkAllSeen : undefined}
            className="p-3"
          />
        ) : null}

        <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
          {summaryReleases.map((release) => (
            <NotificationSummaryItem
              key={release.id}
              release={release}
              isUnread={isReleaseUnread(release, cutoffMs)}
              onSelect={handleSelectRelease}
            />
          ))}
        </div>

        <div className="border-t border-border pt-3">
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-between rounded-xl border border-border bg-secondary text-foreground hover:bg-accent"
            onClick={handleViewAll}
          >
            <span>Ver todas as notificações</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
