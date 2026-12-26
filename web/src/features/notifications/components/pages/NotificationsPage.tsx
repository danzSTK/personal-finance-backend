import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, CheckCheck, Loader2, RotateCcw } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { ExpandableSearch } from '@/shared/components/molecules/ExpandableSearch'
import { Button } from '@/shared/components/ui/button'
import { resolveApiError } from '@/shared/errors'
import { cn } from '@/shared/lib/utils'
import { CHANGELOG_FILTER_OPTIONS } from '../../constants/notifications.constants'
import { CHANGELOG_RELEASES } from '../../data/changelog.entries'
import type {
  ChangelogCategoryFilter,
  ChangelogRelease,
  ChangelogUserSnapshot,
} from '../../types/notifications.types'
import {
  filterChangelogReleases,
  getChangelogNotificationState,
  isReleaseUnread,
} from '../../utils/changelog.utils'
import {
  buildNotificationsSearchParams,
  parseNotificationsUrlState,
} from '../../utils/notificationsUrl.utils'
import { ChangelogReleaseCard } from '../organisms/ChangelogReleaseCard'

interface NotificationsPageProps {
  user: ChangelogUserSnapshot | null
  releases?: readonly ChangelogRelease[]
  isMarkingSeen: boolean
  markSeenError: unknown
  onMarkAllSeen: () => void
  onNavigate: (route: string) => void
}

export const NotificationsPage = ({
  user,
  releases = CHANGELOG_RELEASES,
  isMarkingSeen,
  markSeenError,
  onMarkAllSeen,
  onNavigate,
}: NotificationsPageProps) => {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlState = useMemo(
    () => parseNotificationsUrlState(searchParams),
    [searchParams]
  )

  const [isSearchOpen, setIsSearchOpen] = useState(
    () => urlState.search.length > 0
  )
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const hasAutoMarkedRef = useRef(false)

  const notificationState = useMemo(
    () => getChangelogNotificationState(releases, user),
    [releases, user]
  )

  const [initialCutoffMs, setInitialCutoffMs] = useState<number | null>(
    () => notificationState.cutoffMs
  )

  useEffect(() => {
    if (initialCutoffMs === null && notificationState.cutoffMs !== null) {
      setInitialCutoffMs(notificationState.cutoffMs)
    }
  }, [initialCutoffMs, notificationState.cutoffMs])

  const canMarkSeen = user?.status === 'ACTIVE'

  useEffect(() => {
    if (
      !canMarkSeen ||
      notificationState.unreadCount === 0 ||
      hasAutoMarkedRef.current
    ) {
      return
    }

    hasAutoMarkedRef.current = true
    onMarkAllSeen()
  }, [canMarkSeen, notificationState.unreadCount, onMarkAllSeen])

  useEffect(() => {
    if (!urlState.releaseId) {
      return
    }

    const element = document.getElementById(`release-${urlState.releaseId}`)
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [urlState.releaseId])

  useEffect(() => {
    if (urlState.search.length > 0) {
      setIsSearchOpen(true)
    }
  }, [urlState.search])

  const updateUrlState = (
    patch: Partial<{
      tag: ChangelogCategoryFilter
      search: string
      releaseId: string | null
    }>
  ) => {
    const nextState = {
      tag: patch.tag ?? urlState.tag,
      search: patch.search ?? urlState.search,
      releaseId:
        patch.releaseId !== undefined ? patch.releaseId : urlState.releaseId,
    }
    setSearchParams(buildNotificationsSearchParams(nextState), {
      replace: true,
    })
  }

  const handleOpenSearch = () => {
    setIsSearchOpen(true)
    window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 0)
  }

  const handleClearFilters = () => {
    setIsSearchOpen(false)
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  const filteredReleases = useMemo(
    () => filterChangelogReleases(releases, urlState.tag, urlState.search),
    [releases, urlState.search, urlState.tag]
  )

  const displayCutoffMs = initialCutoffMs ?? notificationState.cutoffMs
  const resolvedError = markSeenError
    ? resolveApiError(markSeenError, 'user.changelog.seen')
    : null
  const showMarkAllButton =
    canMarkSeen && (notificationState.unreadCount > 0 || Boolean(resolvedError))
  const hasActiveFilters =
    urlState.tag !== 'all' || urlState.search.trim().length > 0

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-primary">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Central de Notificações</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Notificações e novidades
          </h1>
          <p className="text-sm text-muted-foreground">
            Acompanhe atualizações do Danfy, novos recursos e avisos importantes
            da sua conta.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {showMarkAllButton ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isMarkingSeen}
              onClick={onMarkAllSeen}
              className="h-10 rounded-xl border-border bg-secondary text-foreground hover:bg-accent"
            >
              {isMarkingSeen ? (
                <Loader2
                  className="mr-2 h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <CheckCheck className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              <span>Marcar tudo como lido</span>
            </Button>
          ) : (
            <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-xs font-medium text-muted-foreground">
              <CheckCheck
                className="h-4 w-4 text-state-income"
                aria-hidden="true"
              />
              <span>Tudo em dia</span>
            </span>
          )}
        </div>
      </header>

      {resolvedError ? (
        <ApiErrorAlert
          error={resolvedError}
          onRetry={canMarkSeen ? onMarkAllSeen : undefined}
        />
      ) : null}

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 scrollbar-none [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          role="group"
          aria-label="Filtrar notificações por categoria"
        >
          {CHANGELOG_FILTER_OPTIONS.map((option) => {
            const isSelected = urlState.tag === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  updateUrlState({ tag: option.value, releaseId: null })
                }
                className={cn(
                  'shrink-0 rounded-xl border px-3 py-2 text-xs font-medium transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'border-primary/40 bg-primary/15 text-foreground'
                    : 'border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-secondary hover:text-foreground'
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center justify-end gap-2">
          <ExpandableSearch
            isOpen={isSearchOpen}
            value={urlState.search}
            inputRef={searchInputRef}
            placeholder="Buscar novidades ou versões..."
            closedLabel="Buscar nas notificações"
            activeLabel="Editar busca nas notificações"
            onOpen={handleOpenSearch}
            onChange={(value) =>
              updateUrlState({ search: value, releaseId: null })
            }
            onClear={() => {
              updateUrlState({ search: '', releaseId: null })
              setIsSearchOpen(false)
            }}
            onBlur={() => {
              if (urlState.search.trim().length === 0) {
                setIsSearchOpen(false)
              }
            }}
          />
        </div>
      </div>

      {filteredReleases.length > 0 ? (
        <div className="min-w-0 space-y-5">
          {filteredReleases.map((release) => (
            <ChangelogReleaseCard
              key={release.id}
              release={release}
              isUnread={isReleaseUnread(release, displayCutoffMs)}
              isHighlighted={urlState.releaseId === release.id}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ) : (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-secondary text-muted-foreground">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            Nenhuma notificação encontrada
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Não encontramos atualizações com os filtros atuais. Limpe os filtros
            para ver todo o histórico de novidades do Danfy.
          </p>
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 rounded-xl border-border bg-secondary text-foreground hover:bg-accent"
              onClick={handleClearFilters}
            >
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              <span>Limpar filtros</span>
            </Button>
          ) : null}
        </section>
      )}
    </div>
  )
}
