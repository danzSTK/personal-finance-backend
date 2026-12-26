import { useEffect, useState } from 'react'
import { CloudOff, Loader2, RefreshCw } from 'lucide-react'
import { BrandLogo } from '@/shared/components/atoms/BrandLogo'
import { Button } from '@/shared/components/ui/button'

export interface ServiceUnavailableScreenProps {
  onRetry: () => void
  isRetrying?: boolean
  retryAfterSeconds?: number | null
  attemptKey?: number
}

const normalizeRetryAfterSeconds = (
  retryAfterSeconds?: number | null
): number => {
  if (
    typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    return Math.ceil(retryAfterSeconds)
  }

  return 0
}

export function ServiceUnavailableScreen({
  onRetry,
  isRetrying = false,
  retryAfterSeconds = null,
  attemptKey = 0,
}: ServiceUnavailableScreenProps) {
  const initialSeconds = normalizeRetryAfterSeconds(retryAfterSeconds)
  const [remainingSeconds, setRemainingSeconds] = useState(initialSeconds)

  useEffect(() => {
    setRemainingSeconds(initialSeconds)

    if (initialSeconds <= 0) {
      return
    }

    const intervalId = window.setInterval(() => {
      setRemainingSeconds((current) => {
        if (current <= 1) {
          window.clearInterval(intervalId)
          return 0
        }

        return current - 1
      })
    }, 1000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [initialSeconds, attemptKey])

  const isDisabled = isRetrying || remainingSeconds > 0

  return (
    <main className="dark relative flex min-h-screen flex-col overflow-hidden bg-app-bg text-app-text">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 flex justify-center"
      >
        <div className="h-72 w-full max-w-xl -translate-y-1/2 rounded-full bg-brand/[0.06] blur-3xl" />
      </div>

      <header className="relative z-10 flex justify-center px-6 pt-8 sm:pt-10">
        <BrandLogo className="w-24 opacity-90 sm:w-28" />
      </header>

      <section className="relative z-10 flex flex-1 items-center justify-center px-6 pb-16 pt-8">
        <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
          <div
            aria-hidden="true"
            className="relative mb-8 flex items-center justify-center"
          >
            <div className="pointer-events-none absolute h-28 w-28 rounded-full bg-brand/10 blur-2xl" />
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-app-border/60 bg-app-surface/40">
              <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-app-border bg-app-panel text-app-muted">
                <CloudOff className="h-5 w-5 stroke-[1.6]" aria-hidden="true" />
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-state-warning ring-4 ring-app-bg" />
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center" role="alert">
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
              Serviço temporariamente indisponível
            </h1>
            <p className="mt-3 max-w-sm text-pretty text-sm leading-relaxed text-app-muted sm:text-base">
              Não foi possível carregar o Danfy agora. Aguarde alguns instantes
              e tente novamente.
            </p>
          </div>

          <div className="mt-8 flex w-full flex-col items-center gap-3">
            <Button
              type="button"
              className="numeric h-11 w-full max-w-xs rounded-xl bg-brand px-6 font-medium text-brand-foreground hover:bg-brand/90 sm:w-auto sm:min-w-52"
              disabled={isDisabled}
              onClick={onRetry}
            >
              {isRetrying ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Tentando novamente...
                </>
              ) : remainingSeconds > 0 ? (
                `Aguarde ${remainingSeconds}s`
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Tentar novamente
                </>
              )}
            </Button>

            <div className="min-h-5">
              {remainingSeconds > 0 && !isRetrying ? (
                <p className="text-xs text-app-muted" aria-live="polite">
                  Você poderá tentar novamente em instantes.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
