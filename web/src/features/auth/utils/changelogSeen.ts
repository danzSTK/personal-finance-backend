import type { MarkChangelogSeenResponse } from '../types'

const isValidIsoTimestamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  Number.isFinite(Date.parse(value))

export const parseMarkChangelogSeenResponse = (
  payload: unknown
): MarkChangelogSeenResponse | null => {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const candidate = payload as Record<string, unknown>
  if (candidate.object !== 'user.changelog_seen') {
    return null
  }

  if (!isValidIsoTimestamp(candidate.lastChangelogSeenAt)) {
    return null
  }

  return {
    object: 'user.changelog_seen',
    lastChangelogSeenAt: candidate.lastChangelogSeenAt,
  }
}

export const resolveMonotonicChangelogSeenAt = (
  current: string | null | undefined,
  incoming: string
): string => {
  if (!current || !isValidIsoTimestamp(current)) {
    return incoming
  }

  const currentMs = Date.parse(current)
  const incomingMs = Date.parse(incoming)

  return currentMs > incomingMs ? current : incoming
}
