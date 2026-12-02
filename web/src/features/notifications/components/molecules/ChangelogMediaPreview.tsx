import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { AspectRatio } from '@/shared/components/ui/aspect-ratio'
import { Button } from '@/shared/components/ui/button'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from '@/shared/components/ui/carousel'
import { cn } from '@/shared/lib/utils'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type {
  ChangelogMedia,
  ChangelogMediaSlide,
} from '../../types/notifications.types'
import { ChangelogIllustrationFallback } from '../atoms/ChangelogIllustrationFallback'

interface ChangelogMediaPreviewProps {
  media: ChangelogMedia
  className?: string
  showCaption?: boolean
  compact?: boolean
}

const getVideoMimeType = (src: string): string | undefined => {
  if (src.endsWith('.webm')) {
    return 'video/webm'
  }
  if (src.endsWith('.mp4')) {
    return 'video/mp4'
  }
  return undefined
}

interface SlideVisualProps {
  slide: ChangelogMediaSlide
  compact: boolean
}

const SlideVisual = ({ slide, compact }: SlideVisualProps) => {
  const [hasImageError, setHasImageError] = useState(false)

  useEffect(() => {
    setHasImageError(false)
  }, [slide.src])

  if (slide.src && !hasImageError) {
    return (
      <div
        className={cn(
          'flex w-full items-center justify-center overflow-hidden bg-app-surface',
          compact
            ? 'h-[220px] sm:h-[248px]'
            : 'h-[248px] sm:h-[276px]'
        )}
      >
        <img
          src={slide.src}
          alt={slide.alt}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setHasImageError(true)}
        />
      </div>
    )
  }

  return (
    <ChangelogIllustrationFallback
      kind={slide.illustration}
      alt={slide.alt}
      className={
        compact
          ? 'min-h-[220px] sm:min-h-[248px]'
          : 'min-h-[248px] sm:min-h-[276px]'
      }
    />
  )
}

export const ChangelogMediaPreview = ({
  media,
  className,
  showCaption = false,
  compact = false,
}: ChangelogMediaPreviewProps) => {
  const prefersReducedMotion = useReducedMotion()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const [carouselApi, setCarouselApi] = useState<CarouselApi>()
  const [activeSlideIndex, setActiveSlideIndex] = useState(0)
  const [hasError, setHasError] = useState(false)
  const [isVisible, setIsVisible] = useState(true)
  const [userPaused, setUserPaused] = useState<boolean | null>(null)

  const slides = media.slides ?? []
  const isCarousel = media.type === 'carousel' && slides.length > 0
  const hasMultipleSlides = slides.length > 1
  const activeSlide = slides[activeSlideIndex] ?? slides[0]

  useEffect(() => {
    setHasError(false)
    setUserPaused(null)
    setActiveSlideIndex(0)
    carouselApi?.scrollTo(0, true)
  }, [carouselApi, media.src, media.fallbackSrc, media.alt])

  useEffect(() => {
    if (!carouselApi) {
      return
    }

    const handleSelect = () => {
      setActiveSlideIndex(carouselApi.selectedScrollSnap())
    }

    handleSelect()
    carouselApi.on('select', handleSelect)
    return () => {
      carouselApi.off('select', handleSelect)
    }
  }, [carouselApi])

  useEffect(() => {
    if (
      media.type !== 'video' ||
      typeof IntersectionObserver === 'undefined' ||
      !containerRef.current
    ) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) {
          setIsVisible(entry.isIntersecting)
        }
      },
      { threshold: 0.25 }
    )

    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [media.type])

  const shouldPlay =
    media.type === 'video' &&
    Boolean(media.src) &&
    !hasError &&
    isVisible &&
    (userPaused === null ? !prefersReducedMotion : !userPaused)

  useEffect(() => {
    const video = videoRef.current
    if (!video || media.type !== 'video' || hasError) {
      return
    }

    if (shouldPlay) {
      const playPromise = video.play?.()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay pode ser bloqueado pelo navegador; o botão Play manual segue disponível.
        })
      }
      return
    }

    video.pause?.()
  }, [hasError, media.type, shouldPlay])

  const handlePrevSlide = () => {
    if (carouselApi) {
      carouselApi.scrollPrev()
    } else {
      setActiveSlideIndex((index) =>
        index === 0 ? slides.length - 1 : index - 1
      )
    }
  }

  const handleNextSlide = () => {
    if (carouselApi) {
      carouselApi.scrollNext()
    } else {
      setActiveSlideIndex((index) =>
        index >= slides.length - 1 ? 0 : index + 1
      )
    }
  }

  const handleTogglePlayback = () => {
    setUserPaused((current) => {
      const currentlyPaused =
        current === null ? prefersReducedMotion : current
      return !currentlyPaused
    })
  }

  if (isCarousel) {
    return (
      <figure className={cn('w-full min-w-0 max-w-full space-y-2', className)}>
        <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-app-surface">
          <Carousel
            setApi={setCarouselApi}
            opts={{ align: 'start', loop: true }}
            className="w-full min-w-0"
          >
            <CarouselContent className="-ml-0">
              {slides.map((slide) => (
                <CarouselItem key={slide.id} className="min-w-0 basis-full pl-0">
                  <SlideVisual slide={slide} compact={compact} />
                </CarouselItem>
              ))}
            </CarouselContent>
          </Carousel>

          {activeSlide ? (
            <div className="flex min-w-0 items-center justify-between gap-2 border-t border-border bg-card px-3 py-2.5 sm:gap-3 sm:px-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {activeSlide.title}
                </p>
                {activeSlide.caption ? (
                  <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                    {activeSlide.caption}
                  </p>
                ) : null}
              </div>

              {hasMultipleSlides ? (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={handlePrevSlide}
                    aria-label="Etapa anterior do fluxo"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <span className="numeric min-w-8 text-center text-[11px] font-medium text-muted-foreground">
                    {activeSlideIndex + 1}/{slides.length}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={handleNextSlide}
                    aria-label="Próxima etapa do fluxo"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {showCaption && media.caption ? (
          <figcaption className="text-xs text-muted-foreground">
            {media.caption}
          </figcaption>
        ) : null}
      </figure>
    )
  }

  const ratio = media.aspectRatio === '4/3' ? 4 / 3 : 16 / 9
  const isPlaying = shouldPlay

  return (
    <figure className={cn('w-full min-w-0 max-w-full space-y-2', className)}>
      <div
        ref={containerRef}
        className="relative overflow-hidden rounded-2xl border border-border bg-app-surface"
      >
        <AspectRatio ratio={ratio}>
          {hasError || !media.src ? (
            <ChangelogIllustrationFallback
              kind={media.fallbackIllustration}
              alt={media.alt}
              className="min-h-0"
            />
          ) : media.type === 'video' ? (
            <div className="relative h-full w-full">
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                loop
                muted
                playsInline
                preload="metadata"
                poster={media.poster}
                aria-label={media.alt}
                onError={() => setHasError(true)}
              >
                <source
                  src={media.src}
                  type={getVideoMimeType(media.src)}
                  onError={
                    media.fallbackSrc ? undefined : () => setHasError(true)
                  }
                />
                {media.fallbackSrc ? (
                  <source
                    src={media.fallbackSrc}
                    type={getVideoMimeType(media.fallbackSrc)}
                    onError={() => setHasError(true)}
                  />
                ) : null}
              </video>

              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                onClick={handleTogglePlayback}
                aria-label={
                  isPlaying
                    ? 'Pausar demonstração animada'
                    : 'Reproduzir demonstração animada'
                }
                aria-pressed={isPlaying}
                className="absolute right-3 bottom-3 h-8 w-8 rounded-lg border border-border bg-background/85 text-foreground backdrop-blur-sm hover:bg-secondary"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
            </div>
          ) : (
            <img
              src={media.src}
              alt={media.alt}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setHasError(true)}
            />
          )}
        </AspectRatio>
      </div>

      {showCaption && media.caption ? (
        <figcaption className="text-xs text-muted-foreground">
          {media.caption}
        </figcaption>
      ) : null}
    </figure>
  )
}
