import { ArrowRight, CalendarDays, Sparkles } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'
import type { ChangelogRelease } from '../../types/notifications.types'
import { formatReleaseDate } from '../../utils/changelog.utils'
import { ChangelogTagBadge } from '../atoms/ChangelogTagBadge'
import { UnreadIndicator } from '../atoms/UnreadIndicator'
import { ChangelogHighlightCard } from '../molecules/ChangelogHighlightCard'
import { ChangelogMediaPreview } from '../molecules/ChangelogMediaPreview'

interface ChangelogReleaseCardProps {
  release: ChangelogRelease
  isUnread: boolean
  isHighlighted?: boolean
  onNavigate: (route: string) => void
}

export const ChangelogReleaseCard = ({
  release,
  isUnread,
  isHighlighted = false,
  onNavigate,
}: ChangelogReleaseCardProps) => {
  const isFeaturedRelease = release.announcementMode === 'modal'

  return (
    <section
      id={`release-${release.id}`}
      data-release-id={release.id}
      aria-labelledby={`release-heading-${release.id}`}
      className={cn(
        'min-w-0 max-w-full rounded-2xl border bg-card p-4 transition sm:p-6',
        isHighlighted
          ? 'border-primary/50 ring-2 ring-primary/30'
          : isFeaturedRelease
            ? 'border-primary/30'
            : 'border-border'
      )}
    >
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'numeric inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold',
                isFeaturedRelease
                  ? 'border-primary/35 bg-primary/15 text-primary'
                  : 'border-border bg-secondary text-foreground'
              )}
            >
              {isFeaturedRelease ? (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              ) : null}
              <span>v{release.version}</span>
            </span>

            {isUnread ? <UnreadIndicator variant="pill" /> : null}

            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <time dateTime={release.publishedAt}>
                {formatReleaseDate(release.publishedAt)}
              </time>
            </span>
          </div>

          <h2
            id={`release-heading-${release.id}`}
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            {release.headline}
          </h2>

          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            {release.summary}
          </p>
        </div>
      </header>

      {isFeaturedRelease ? (
        <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          {release.highlights.map((highlight, index) => (
            <ChangelogHighlightCard
              key={highlight.id}
              highlight={highlight}
              featured
              onNavigate={onNavigate}
              className={
                index === 0 && release.highlights.length % 2 === 1
                  ? 'lg:col-span-2'
                  : undefined
              }
            />
          ))}
        </div>
      ) : (
        <div className="mt-4 min-w-0 divide-y divide-border">
          {release.highlights.map((highlight) => (
            <article
              key={highlight.id}
              className="flex min-w-0 flex-col gap-3 py-4 first:pt-1 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <ChangelogTagBadge tag={highlight.tag} />
                  <h3 className="text-sm font-semibold text-foreground sm:text-base">
                    {highlight.title}
                  </h3>
                </div>
                <p className="text-sm leading-6 text-muted-foreground">
                  {highlight.description}
                </p>
                {highlight.media ? (
                  <div className="pt-2">
                    <ChangelogMediaPreview
                      media={highlight.media}
                      className="max-w-lg"
                    />
                  </div>
                ) : null}
              </div>

              {highlight.cta ? (
                <div className="shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-xl border-border bg-secondary text-foreground hover:bg-accent"
                    onClick={() => onNavigate(highlight.cta!.route)}
                  >
                    <span>{highlight.cta.label}</span>
                    <ArrowRight
                      className="ml-1.5 h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
