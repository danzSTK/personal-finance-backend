import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMarkChangelogSeen } from '@/features/auth/api/mutations'
import { useUser } from '@/features/auth/api/queries'
import { AuthAppShell } from '@/features/auth/components/templates/AuthAppShell'
import { useAuthStore } from '@/features/auth/stores/auth.store'
import { NotificationsPage } from '@/features/notifications'

/**
 * Thin route-level composer connecting the isolated `notifications` module with
 * `AuthAppShell`, authenticated user profile, and `POST /users/me/changelog-seen`.
 */
export function NotificationsRoutePage() {
  const navigate = useNavigate()
  const { data: userFromApi } = useUser()
  const userFromStore = useAuthStore((state) => state.user)
  const currentUser = userFromApi ?? userFromStore

  const {
    mutate: markChangelogSeen,
    isPending: isMarkingSeen,
    error: markSeenError,
  } = useMarkChangelogSeen()

  const handleMarkAllSeen = useCallback(() => {
    markChangelogSeen()
  }, [markChangelogSeen])

  const handleNavigate = useCallback(
    (route: string) => {
      navigate(route)
    },
    [navigate]
  )

  return (
    <AuthAppShell
      activeSection="notifications"
      title="Notificações"
      subtitle="Novidades e atualizações do Danfy"
    >
      <NotificationsPage
        user={currentUser}
        isMarkingSeen={isMarkingSeen}
        markSeenError={markSeenError}
        onMarkAllSeen={handleMarkAllSeen}
        onNavigate={handleNavigate}
      />
    </AuthAppShell>
  )
}
