import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ServiceUnavailableScreen } from '@/shared/components/organisms/ServiceUnavailableScreen'
import { Toaster } from '@/shared/components/organisms/Toaster'
import {
  isPlatformServiceUnavailableError,
  parseRetryAfterSeconds,
  showApiErrorToast,
} from '@/shared/errors'
import { api } from '../../api/auth.api'
import { useAuthStore } from '../../stores/auth.store'
import { useSignInNoticeStore } from '../../stores/signInNotice.store'
import type { OAuthCallbackParams, SignInNotice, User } from '../../types'
import {
  AUTH_API_ENDPOINTS,
  AUTH_QUERY_KEYS,
  AUTH_ROUTES,
  GOOGLE_CALLBACK_ERROR_NOTICES,
  SIGN_IN_NOTICES,
} from '../../constants/auth.constants'
import { resolvePostAuthRoute } from '../../utils/emailVerification'
import {
  buildSignInState,
  readGoogleSignInDestination,
} from '../../utils/postAuthDestination'

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const setAuth = useAuthStore((state) => state.setAuth)
  const [unavailable, setUnavailable] = useState<{
    retryAfterSeconds: number | null
    attempt: number
  } | null>(null)
  const [isRetrying, setIsRetrying] = useState(false)

  const completeAuth = useCallback(
    async (isManualRetry = false) => {
      if (isManualRetry) {
        setIsRetrying(true)
      }

      try {
        const { data: user } = await api.get<User>(AUTH_API_ENDPOINTS.me)

        setUnavailable(null)
        setAuth(user)
        await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })

        navigate(resolvePostAuthRoute(user, readGoogleSignInDestination()), {
          replace: true,
        })
      } catch (requestError) {
        if (isPlatformServiceUnavailableError(requestError)) {
          setUnavailable((prev) => ({
            retryAfterSeconds: parseRetryAfterSeconds(requestError),
            attempt: (prev?.attempt ?? 0) + 1,
          }))
          return
        }

        showApiErrorToast(requestError, 'auth.sign-in')

        navigate(AUTH_ROUTES.signInAlias, {
          replace: true,
          state: buildSignInState(readGoogleSignInDestination()),
        })
      } finally {
        setIsRetrying(false)
      }
    },
    [navigate, queryClient, setAuth]
  )

  useEffect(() => {
    const callbackParams: OAuthCallbackParams = {
      error: searchParams.get('error') ?? undefined,
      error_description: searchParams.get('error_description') ?? undefined,
    }

    if (callbackParams.error) {
      useSignInNoticeStore
        .getState()
        .setNotice(resolveCallbackNotice(callbackParams.error))

      navigate(AUTH_ROUTES.signInAlias, {
        replace: true,
        state: buildSignInState(readGoogleSignInDestination()),
      })
      return
    }

    void completeAuth(false)
  }, [completeAuth, navigate, searchParams])

  if (unavailable !== null) {
    return (
      <ServiceUnavailableScreen
        retryAfterSeconds={unavailable.retryAfterSeconds}
        attemptKey={unavailable.attempt}
        isRetrying={isRetrying}
        onRetry={() => void completeAuth(true)}
      />
    )
  }

  return (
    <div className="dark flex min-h-screen items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">
        Finalizando login com Google...
      </p>
      <Toaster />
    </div>
  )
}

const resolveCallbackNotice = (errorCode: string): SignInNotice =>
  Object.prototype.hasOwnProperty.call(GOOGLE_CALLBACK_ERROR_NOTICES, errorCode)
    ? GOOGLE_CALLBACK_ERROR_NOTICES[errorCode]
    : SIGN_IN_NOTICES.googleSignInFailed
