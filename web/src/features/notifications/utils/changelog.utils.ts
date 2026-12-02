import { NOTIFICATIONS_MAX_BADGE_COUNT } from '../constants/notifications.constants'
import type {
  ChangelogCategoryFilter,
  ChangelogNotificationState,
  ChangelogRelease,
  ChangelogUserSnapshot,
} from '../types/notifications.types'

const ISO_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/

const LONG_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

export const isValidUtcIsoTimestamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  ISO_UTC_REGEX.test(value) &&
  Number.isFinite(Date.parse(value))

export const parseUtcTimestampMs = (
  value: string | null | undefined
): number | null => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }

  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Calcula a data de corte de leitura conforme contrato do backend:
 * cutoff = max(lastChangelogSeenAt, createdAt).
 * Retorna null (fail-closed) se o usuário não possuir createdAt válido.
 */
export const resolveChangelogCutoffMs = (
  user: Pick<
    ChangelogUserSnapshot,
    'createdAt' | 'lastChangelogSeenAt'
  > | null
): number | null => {
  if (!user) {
    return null
  }

  const createdAtMs = parseUtcTimestampMs(user.createdAt)
  if (createdAtMs === null) {
    return null
  }

  const lastSeenAtMs = parseUtcTimestampMs(user.lastChangelogSeenAt)
  if (lastSeenAtMs === null) {
    return createdAtMs
  }

  return Math.max(createdAtMs, lastSeenAtMs)
}

export const isReleaseUnread = (
  release: Pick<ChangelogRelease, 'publishedAt'>,
  cutoffMs: number | null
): boolean => {
  if (cutoffMs === null) {
    return false
  }

  const publishedAtMs = parseUtcTimestampMs(release.publishedAt)
  if (publishedAtMs === null) {
    return false
  }

  return publishedAtMs > cutoffMs
}

export const getUnreadReleases = (
  releases: readonly ChangelogRelease[],
  cutoffMs: number | null
): ChangelogRelease[] => {
  if (cutoffMs === null) {
    return []
  }

  return releases.filter((release) => isReleaseUnread(release, cutoffMs))
}

export const getPendingModalRelease = (
  unreadReleases: readonly ChangelogRelease[]
): ChangelogRelease | null =>
  unreadReleases.find((release) => release.announcementMode === 'modal') ?? null

export const getChangelogNotificationState = (
  releases: readonly ChangelogRelease[],
  user: ChangelogUserSnapshot | null
): ChangelogNotificationState => {
  const cutoffMs = resolveChangelogCutoffMs(user)
  const unreadReleases = getUnreadReleases(releases, cutoffMs)
  const pendingModalRelease =
    user?.status === 'ACTIVE' ? getPendingModalRelease(unreadReleases) : null

  return {
    cutoffMs,
    unreadReleases,
    unreadCount: unreadReleases.length,
    pendingModalRelease,
  }
}

export const formatUnreadBadgeCount = (count: number): string =>
  count > NOTIFICATIONS_MAX_BADGE_COUNT
    ? `${NOTIFICATIONS_MAX_BADGE_COUNT}+`
    : String(Math.max(0, count))

export const formatReleaseDate = (isoTimestamp: string): string => {
  const timestampMs = parseUtcTimestampMs(isoTimestamp)
  if (timestampMs === null) {
    return ''
  }

  return LONG_DATE_FORMATTER.format(new Date(timestampMs))
}

export const formatReleaseShortDate = (isoTimestamp: string): string => {
  const timestampMs = parseUtcTimestampMs(isoTimestamp)
  if (timestampMs === null) {
    return ''
  }

  return SHORT_DATE_FORMATTER.format(new Date(timestampMs))
}

export const filterChangelogReleases = (
  releases: readonly ChangelogRelease[],
  tag: ChangelogCategoryFilter,
  search: string
): ChangelogRelease[] => {
  const normalizedSearch = search.trim().toLowerCase()

  return releases.reduce<ChangelogRelease[]>((acc, release) => {
    const releaseMatchesSearch =
      normalizedSearch.length === 0 ||
      release.version.toLowerCase().includes(normalizedSearch) ||
      release.headline.toLowerCase().includes(normalizedSearch) ||
      release.summary.toLowerCase().includes(normalizedSearch)

    const filteredHighlights = release.highlights.filter((highlight) => {
      const tagMatches = tag === 'all' || highlight.tag === tag
      if (!tagMatches) {
        return false
      }

      if (normalizedSearch.length === 0 || releaseMatchesSearch) {
        return true
      }

      const bulletsMatch =
        highlight.bullets?.some((bullet) =>
          bullet.toLowerCase().includes(normalizedSearch)
        ) ?? false

      return (
        highlight.title.toLowerCase().includes(normalizedSearch) ||
        highlight.description.toLowerCase().includes(normalizedSearch) ||
        bulletsMatch
      )
    })

    if (filteredHighlights.length > 0) {
      acc.push({
        ...release,
        highlights: filteredHighlights,
      })
    }

    return acc
  }, [])
}
