import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/shared/components/ui/drawer'
import { useIsMobile } from '@/shared/hooks/use-mobile'
import { cn } from '@/shared/lib/utils'
import { NOTIFICATIONS_ROUTE } from '../../constants/notifications.constants'
import type { ChangelogRelease } from '../../types/notifications.types'
import { formatReleaseDate } from '../../utils/changelog.utils'
import { ChangelogTagBadge } from '../atoms/ChangelogTagBadge'
import { ChangelogMediaPreview } from '../molecules/ChangelogMediaPreview'

interface WhatsNewModalProps {
  open: boolean
  release: ChangelogRelease | null
  onDismiss: () => void
  onNavigate: (route: string) => void
}

export const WhatsNewModal = ({
  open,
  release,
  onDismiss,
  onNavigate,
}: WhatsNewModalProps) => {
  const isMobile = useIsMobile()
  const [activeSlideIndex, setActiveSlideIndex] = useState(0)

  const highlights = release?.highlights ?? []
  const totalSlides = highlights.length
  const hasMultipleSlides = totalSlides > 1
  const currentHighlight = highlights[activeSlideIndex] ?? highlights[0]
  const isFirstSlide = activeSlideIndex === 0
  const isLastSlide = activeSlideIndex >= totalSlides - 1

  useEffect(() => {
    if (open) {
      setActiveSlideIndex(0)
    }
  }, [open, release?.id])

  if (!release) {
    return null
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onDismiss()
    }
  }

  const handlePrevSlide = () => {
    setActiveSlideIndex((index) => Math.max(0, index - 1))
  }

  const handleNextSlide = () => {
    if (isLastSlide) {
      onDismiss()
      return
    }

    setActiveSlideIndex((index) => Math.min(totalSlides - 1, index + 1))
  }

  const handleNavigateAndDismiss = (route: string) => {
    onDismiss()
    onNavigate(route)
  }

  const bodyContent = (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span className="numeric">Novidades • v{release.version}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {formatReleaseDate(release.publishedAt)}
          </span>
        </div>

        {hasMultipleSlides ? (
          <span className="numeric text-xs font-medium text-muted-foreground">
            {activeSlideIndex + 1} de {totalSlides}
          </span>
        ) : null}
      </div>

      {currentHighlight ? (
        <div key={currentHighlight.id} className="min-w-0 space-y-4">
          {currentHighlight.media ? (
            <ChangelogMediaPreview media={currentHighlight.media} compact />
          ) : null}

          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ChangelogTagBadge tag={currentHighlight.tag} />
              {currentHighlight.cta ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary/10 hover:text-primary"
                  onClick={() =>
                    handleNavigateAndDismiss(currentHighlight.cta!.route)
                  }
                >
                  <span>{currentHighlight.cta.label}</span>
                  <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            <h3 className="text-base font-semibold text-foreground sm:text-lg">
              {currentHighlight.title}
            </h3>

            <p className="text-sm leading-6 text-muted-foreground">
              {currentHighlight.description}
            </p>

            {currentHighlight.bullets && currentHighlight.bullets.length > 0 ? (
              <ul className="space-y-1.5 pt-0.5">
                {currentHighlight.bullets.slice(0, 3).map((bullet) => (
                  <li
                    key={bullet}
                    className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Ver todas as notificações"
          className="h-9 shrink-0 whitespace-nowrap rounded-xl px-2.5 text-muted-foreground hover:text-foreground"
          onClick={() => handleNavigateAndDismiss(NOTIFICATIONS_ROUTE)}
        >
          Ver todas
        </Button>

        {hasMultipleSlides ? (
          <div
            className="flex items-center justify-center gap-1.5"
            role="tablist"
            aria-label="Destaques da atualização"
          >
            {highlights.map((highlight, index) => (
              <button
                key={highlight.id}
                type="button"
                role="tab"
                aria-selected={index === activeSlideIndex}
                aria-label={`Ir para destaque ${index + 1}: ${highlight.title}`}
                onClick={() => setActiveSlideIndex(index)}
                className={cn(
                  'h-1.5 rounded-full transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  index === activeSlideIndex
                    ? 'w-5 bg-primary'
                    : 'w-1.5 bg-muted-foreground/40 hover:bg-muted-foreground/70'
                )}
              />
            ))}
          </div>
        ) : null}

        <div className="flex shrink-0 items-center gap-1.5">
          {hasMultipleSlides && !isFirstSlide ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Destaque anterior"
              className="h-9 w-9 shrink-0 rounded-xl border-border bg-secondary text-foreground hover:bg-accent"
              onClick={handlePrevSlide}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : null}

          <Button
            type="button"
            size="sm"
            className="h-9 shrink-0 whitespace-nowrap rounded-xl px-4"
            onClick={handleNextSlide}
          >
            <span>
              {hasMultipleSlides && !isLastSlide ? 'Próximo' : 'Entendi'}
            </span>
            {hasMultipleSlides && !isLastSlide ? (
              <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
            ) : null}
          </Button>
        </div>
      </div>
    </div>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent className="max-h-[90vh] px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="min-w-0 overflow-y-auto px-1 pt-2">
            <DrawerHeader className="px-0 pb-2 text-left">
              <DrawerTitle className="text-lg font-semibold text-foreground">
                {release.headline}
              </DrawerTitle>
              <DrawerDescription className="text-sm text-muted-foreground">
                {release.summary}
              </DrawerDescription>
            </DrawerHeader>
            {bodyContent}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border border-border bg-card p-6 sm:max-w-2xl">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="text-xl font-semibold text-foreground">
            {release.headline}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {release.summary}
          </DialogDescription>
        </DialogHeader>
        {bodyContent}
      </DialogContent>
    </Dialog>
  )
}
