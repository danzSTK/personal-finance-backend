import { useCallback, useEffect, useState } from 'react'
import {
  NOTIFICATIONS_ROUTE,
  NOTIFICATIONS_STORAGE_PREFIX,
} from '../constants/notifications.constants'
import type {
  ChangelogRelease,
  ChangelogUserSnapshot,
} from '../types/notifications.types'

interface UseWhatsNewModalControllerOptions {
  user: ChangelogUserSnapshot | null
  pendingModalRelease: ChangelogRelease | null
  currentPathname: string
}

const buildDismissStorageKey = (userId: string, releaseId: string): string =>
  `${NOTIFICATIONS_STORAGE_PREFIX}:${userId}:${releaseId}`

const readSessionDismissed = (userId: string, releaseId: string): boolean => {
  if (typeof window === 'undefined') {
    return false
  }

  try {
    return (
      window.sessionStorage.getItem(
        buildDismissStorageKey(userId, releaseId)
      ) === 'true'
    )
  } catch {
    return false
  }
}

const persistSessionDismissed = (userId: string, releaseId: string): void => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.sessionStorage.setItem(
      buildDismissStorageKey(userId, releaseId),
      'true'
    )
  } catch {
    // Ignora storage indisponível; o state em memória ainda evita loop na sessão.
  }
}

export const useWhatsNewModalController = ({
  user,
  pendingModalRelease,
  currentPathname,
}: UseWhatsNewModalControllerOptions) => {
  const [dismissedKeys, setDismissedKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  const currentKey =
    user && pendingModalRelease
      ? buildDismissStorageKey(user.id, pendingModalRelease.id)
      : null

  useEffect(() => {
    if (!user || !pendingModalRelease || !currentKey) {
      return
    }

    if (readSessionDismissed(user.id, pendingModalRelease.id)) {
      setDismissedKeys((prev) => {
        if (prev.has(currentKey)) {
          return prev
        }
        const next = new Set(prev)
        next.add(currentKey)
        return next
      })
    }
  }, [currentKey, pendingModalRelease, user])

  const isDismissed = Boolean(
    currentKey &&
      (dismissedKeys.has(currentKey) ||
        (user &&
          pendingModalRelease &&
          readSessionDismissed(user.id, pendingModalRelease.id)))
  )

  const isNotificationsPage = currentPathname.startsWith(NOTIFICATIONS_ROUTE)

  const isOpen = Boolean(
    user &&
      user.status === 'ACTIVE' &&
      pendingModalRelease &&
      !isNotificationsPage &&
      !isDismissed
  )

  const dismissCurrentRelease = useCallback(() => {
    if (!user || !pendingModalRelease) {
      return
    }

    const key = buildDismissStorageKey(user.id, pendingModalRelease.id)
    persistSessionDismissed(user.id, pendingModalRelease.id)
    setDismissedKeys((prev) => {
      if (prev.has(key)) {
        return prev
      }
      const next = new Set(prev)
      next.add(key)
      return next
    })
  }, [pendingModalRelease, user])

  return {
    isOpen,
    activeRelease: isOpen ? pendingModalRelease : null,
    dismissCurrentRelease,
  }
}
