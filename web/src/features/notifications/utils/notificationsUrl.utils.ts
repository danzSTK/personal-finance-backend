import {
  ALLOWED_CHANGELOG_TAGS,
  NOTIFICATIONS_ROUTE,
  NOTIFICATIONS_URL_PARAMS,
} from '../constants/notifications.constants'
import type {
  ChangelogCategoryFilter,
  NotificationsUrlState,
} from '../types/notifications.types'

export const parseNotificationsUrlState = (
  searchParams: URLSearchParams
): NotificationsUrlState => {
  const rawTag = searchParams.get(NOTIFICATIONS_URL_PARAMS.tag)
  const tag: ChangelogCategoryFilter =
    rawTag && ALLOWED_CHANGELOG_TAGS.has(rawTag)
      ? (rawTag as ChangelogCategoryFilter)
      : 'all'

  const rawSearch = searchParams.get(NOTIFICATIONS_URL_PARAMS.search) ?? ''
  const search = rawSearch.trim()

  const rawRelease = searchParams.get(NOTIFICATIONS_URL_PARAMS.release)
  const releaseId =
    rawRelease && rawRelease.trim().length > 0 ? rawRelease.trim() : null

  return {
    tag,
    search,
    releaseId,
  }
}

export const buildNotificationsSearchParams = (
  state: NotificationsUrlState
): URLSearchParams => {
  const params = new URLSearchParams()

  if (state.tag !== 'all') {
    params.set(NOTIFICATIONS_URL_PARAMS.tag, state.tag)
  }

  const trimmedSearch = state.search.trim()
  if (trimmedSearch.length > 0) {
    params.set(NOTIFICATIONS_URL_PARAMS.search, trimmedSearch)
  }

  if (state.releaseId && state.releaseId.trim().length > 0) {
    params.set(NOTIFICATIONS_URL_PARAMS.release, state.releaseId.trim())
  }

  return params
}

export const buildNotificationsReleaseRoute = (releaseId?: string): string => {
  if (!releaseId) {
    return NOTIFICATIONS_ROUTE
  }

  const params = new URLSearchParams()
  params.set(NOTIFICATIONS_URL_PARAMS.release, releaseId)
  return `${NOTIFICATIONS_ROUTE}?${params.toString()}`
}
