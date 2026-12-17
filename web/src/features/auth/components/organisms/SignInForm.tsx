import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate, useLocation } from 'react-router-dom'
import { Loader2, Lock, Mail } from 'lucide-react'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { applyApiFieldErrors, resolveApiError } from '@/shared/errors'

import { FormField } from '../molecules/FormField'
import { SignInNoticeAlert } from '../molecules/SignInNoticeAlert'
import { Button } from '../atoms'
import { useSignIn } from '../../api/mutations'
import {
  useSignInNoticeStore,
  type SignInNotice,
} from '../../stores/signInNotice.store'
import { signInSchema, type SignInFormData } from '../../utils/validation'
import { AUTH_ROUTES } from '../../constants/auth.constants'
import { resolvePostAuthRoute } from '../../utils/emailVerification'

const SIGN_IN_FIELD_MAP = { email: 'email', password: 'password' } as const

const inputClassName =
  'h-11 rounded-lg border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary'

export const SignInForm = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { mutate: signIn, isPending, error } = useSignIn()
  const from = resolveRedirectPath(location.state)
  const errorPresentation = useMemo(
    () => (error ? resolveApiError(error, 'auth.sign-in') : null),
    [error]
  )
  const [notice, setNotice] = useState<SignInNotice | null>(null)

  // Consome uma única vez; o estado local sobrevive ao remount do StrictMode.
  useEffect(() => {
    const pendingNotice = useSignInNoticeStore.getState().consumeNotice()

    if (pendingNotice) {
      setNotice(pendingNotice)
    }
  }, [])

  const hasMappedFieldErrors =
    errorPresentation?.fieldErrors.some(
      ({ field }) => field in SIGN_IN_FIELD_MAP
    ) ?? false

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isValid },
  } = useForm<SignInFormData>({
    resolver: zodResolver(signInSchema),
    mode: 'onChange',
  })

  useEffect(() => {
    if (!errorPresentation) return

    applyApiFieldErrors<SignInFormData>({
      fieldErrors: errorPresentation.fieldErrors,
      fieldMap: SIGN_IN_FIELD_MAP,
      setError,
      setFocus,
    })
  }, [errorPresentation, setError, setFocus])

  const canSubmit = !isPending && isValid

  const onSubmit = (data: SignInFormData) => {
    setNotice(null)
    // O backend rejeita propriedades extras: envia só `email` e `password`.
    signIn(
      { email: data.email, password: data.password },
      {
        onSuccess: (user) => {
          navigate(resolvePostAuthRoute(user, from), { replace: true })
        },
      }
    )
  }

  return (
    <div className="space-y-4">
      {notice ? (
        <SignInNoticeAlert notice={notice} onDismiss={() => setNotice(null)} />
      ) : null}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="Email"
          type="email"
          {...register('email')}
          error={errors.email?.message}
          prefixIcon={<Mail className="h-4 w-4 text-muted-foreground" />}
          disabled={isPending}
          required
          autoComplete="email"
          className={inputClassName}
        />

        <FormField
          label="Senha"
          type="password"
          {...register('password')}
          error={errors.password?.message}
          prefixIcon={<Lock className="h-4 w-4 text-muted-foreground" />}
          disabled={isPending}
          required
          autoComplete="current-password"
          className={inputClassName}
        />

        {errorPresentation && !hasMappedFieldErrors ? (
          <ApiErrorAlert error={errorPresentation} />
        ) : null}

        <Button
          type="submit"
          disabled={!canSubmit}
          className="h-11 w-full rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary"
        >
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Entrando...
            </>
          ) : (
            'Entrar'
          )}
        </Button>
      </form>
    </div>
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const resolveRedirectPath = (state: unknown): string => {
  if (!isRecord(state)) {
    return AUTH_ROUTES.dashboard
  }

  const from = state.from

  if (!isRecord(from)) {
    return AUTH_ROUTES.dashboard
  }

  const pathname = from.pathname

  if (typeof pathname === 'string' && pathname.startsWith('/')) {
    return pathname
  }

  return AUTH_ROUTES.dashboard
}
