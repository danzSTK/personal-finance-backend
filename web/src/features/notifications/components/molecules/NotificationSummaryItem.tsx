import { ChevronRight } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import type { ChangelogRelease } from '../../types/notifications.types'
import { formatReleaseShortDate } from '../../utils/changelog.utils'
import { ChangelogTagBadge } from '../atoms/ChangelogTagBadge'
import { UnreadIndicator } from '../atoms/UnreadIndicator'

interface NotificationSummaryItemProps {
  release: ChangelogRelease
  isUnread: boolean
  onSelect: (releaseId: string) => void
}

export const NotificationSummaryItem = ({
  release,
  isUnread,
  onSelect,
}: NotificationSummaryItemProps) => {
  const primaryTag = release.highlights[0]?.tag ?? 'new'

  return (
    <button
      type="button"
      onClick={() => onSelect(release.id)}
      className={cn(
        'group flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover',
        isUnread
          ? 'border-primary/30 bg-primary/10 hover:bg-primary/15'
          : 'border-border bg-secondary/60 hover:bg-secondary'
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="numeric rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
            v{release.version}
          </span>
          <ChangelogTagBadge tag={primaryTag} className="px-2 py-0 text-[11px]" />
          {isUnread ? (
            <UnreadIndicator variant="pill" className="px-2 py-0 text-[11px]" />
          ) : null}
        </div>

        <p className="line-clamp-1 text-sm font-medium text-foreground">
          {release.headline}
        </p>

        <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
          {release.summary}
        </p>

        <p className="text-[11px] text-muted-foreground">
          {formatReleaseShortDate(release.publishedAt)}
        </p>
      </div>

      <ChevronRight
        className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
        aria-hidden="true"
      />
    </button>
  )
}
