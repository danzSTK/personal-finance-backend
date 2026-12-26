import { ArrowRight, Check } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'
import type { ChangelogHighlight } from '../../types/notifications.types'
import { ChangelogTagBadge } from '../atoms/ChangelogTagBadge'
import { ChangelogMediaPreview } from './ChangelogMediaPreview'

interface ChangelogHighlightCardProps {
  highlight: ChangelogHighlight
  featured?: boolean
  onNavigate?: (route: string) => void
  className?: string
}

export const ChangelogHighlightCard = ({
  highlight,
  featured = false,
  onNavigate,
  className,
}: ChangelogHighlightCardProps) => {
  return (
    <article
      className={cn(
        'flex min-w-0 max-w-full flex-col gap-4 rounded-2xl border border-border bg-secondary/50 p-3.5 sm:p-5',
        featured && 'bg-card',
        className
      )}
    >
      {highlight.media ? (
        <ChangelogMediaPreview
          media={highlight.media}
          showCaption={featured}
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChangelogTagBadge tag={highlight.tag} />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {highlight.title}
          </h3>
          <p className="text-sm leading-6 text-muted-foreground">
            {highlight.description}
          </p>
        </div>

        {highlight.bullets && highlight.bullets.length > 0 ? (
          <ul className="space-y-1.5 pt-0.5">
            {highlight.bullets.map((bullet) => (
              <li
                key={bullet}
                className="flex items-start gap-2 text-xs leading-5 text-muted-foreground sm:text-sm"
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Check className="h-3 w-3" aria-hidden="true" />
                </span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {highlight.cta && onNavigate ? (
          <div className="mt-auto pt-2">
            <Button
              type="button"
              variant={featured ? 'default' : 'outline'}
              size="sm"
              className="rounded-xl"
              onClick={() => onNavigate(highlight.cta!.route)}
            >
              <span>{highlight.cta.label}</span>
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>
    </article>
  )
}
