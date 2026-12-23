import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/utils'

interface ChangelogStageCanvasProps {
  alt: string
  className?: string
  children: ReactNode
}

/**
 * Palco Danfy Dark das ilustrações do changelog: expõe a cena como uma única
 * imagem acessível (`role="img"` + `aria-label`) e esconde o conteúdo
 * decorativo de leitores de tela.
 */
export const ChangelogStageCanvas = ({
  alt,
  className,
  children,
}: ChangelogStageCanvasProps) => (
  <div
    role="img"
    aria-label={alt}
    className={cn(
      'relative flex h-full min-h-[248px] w-full min-w-0 max-w-full items-center justify-center overflow-hidden bg-app-surface p-3 sm:min-h-[276px] sm:p-6',
      className
    )}
  >
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-16 right-8 h-40 w-40 rounded-full bg-primary/12 blur-3xl"
    />
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-16 left-8 h-36 w-36 rounded-full bg-state-info/10 blur-3xl"
    />
    <div
      aria-hidden="true"
      className="@container relative z-10 w-full min-w-0 max-w-lg"
    >
      {children}
    </div>
  </div>
)
