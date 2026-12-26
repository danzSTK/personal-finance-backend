import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors'
import { api } from '../../api/auth.api'
import { useAuthStore } from '../../stores/auth.store'
import { useSignInNoticeStore } from '../../stores/signInNotice.store'
import { saveGoogleSignInDestination } from '../../utils/postAuthDestination'
import type { User } from '../../types'
import { AuthCallbackPage } from './AuthCallbackPage'

vi.mock('../../api/auth.api', () => ({
  api: { get: vi.fn() },
}))

const ACTIVE_USER: User = {
  id: 'user-1',
  userName: 'daniel',
  email: 'daniel@danfy.app',
  avatarUrl: null,
  firstName: 'Daniel',
  lastName: 'Silva',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  providers: [{ provider: 'GOOGLE', linkedAt: '2026-01-01T00:00:00.000Z' }],
}

const SignInProbe = () => {
  const location = useLocation()

  return (
    <>
      <p>sign-in:{location.pathname}</p>
      <output data-testid="from">{JSON.stringify(location.state)}</output>
    </>
  )
}

const BudgetsProbe = () => {
  const location = useLocation()

  return <p>budgets:{location.pathname + location.search}</p>
}

const DashboardProbe = () => {
  const location = useLocation()

  return <p>dashboard:{location.pathname}</p>
}

const renderCallback = (search: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/auth/callback${search}`]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/sign-in" element={<SignInProbe />} />
          <Route path="/dashboard" element={<DashboardProbe />} />
          <Route path="/budgets" element={<BudgetsProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )

describe('AuthCallbackPage — destino depois do login com Google', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    useAuthStore.getState().clearAuth()
    saveGoogleSignInDestination('/budgets?month=2026-11')
  })

  it('volta para a página que a pessoa pediu', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: ACTIVE_USER })

    const view = renderCallback('')

    expect(
      await view.findByText('budgets:/budgets?month=2026-11')
    ).toBeInTheDocument()
  })

  it('devolve o destino ao login quando o Google recusa', async () => {
    const view = renderCallback('?error=account_link_required')

    const state = (await view.findByTestId('from')).textContent ?? ''
    expect(JSON.parse(state)).toEqual({
      from: { pathname: '/budgets', search: '?month=2026-11' },
    })
  })
})

describe('AuthCallbackPage — erros do OAuth Google', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.mocked(api.get).mockReset()
    useSignInNoticeStore.setState({ notice: null })
    useAuthStore.getState().clearAuth()
  })

  it.each([
    ['account_link_required', 'google-account-link-required'],
    ['google_email_not_verified', 'google-email-not-verified'],
    ['google_oauth_failed', 'google-oauth-failed'],
    ['algo_desconhecido', 'google-sign-in-failed'],
    ['constructor', 'google-sign-in-failed'],
  ])('?error=%s define o aviso %s e volta ao login', async (code, notice) => {
    const view = renderCallback(`?error=${code}`)

    await waitFor(() =>
      expect(view.getByText('sign-in:/sign-in')).toBeInTheDocument()
    )
    expect(useSignInNoticeStore.getState().notice).toBe(notice)
  })

  it('exibe ServiceUnavailableScreen quando GET /users/me falha com 503 DATABASE_UNAVAILABLE e conclui login ao tentar novamente', async () => {
    vi.mocked(api.get)
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 503,
          headers: {},
          data: {
            statusCode: 503,
            code: API_ERROR_CODES.databaseUnavailable,
            message: 'Service temporarily unavailable.',
            path: '/users/me',
            timestamp: '2026-12-16T12:00:00.000Z',
            details: null,
          },
        },
      })
      .mockResolvedValueOnce({ data: ACTIVE_USER })

    renderCallback('')

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Serviço temporariamente indisponível'
      )
    })

    expect(screen.queryByText('sign-in:/sign-in')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => {
      expect(screen.getByText('dashboard:/dashboard')).toBeInTheDocument()
    })

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().user).toEqual(ACTIVE_USER)
    expect(api.get).toHaveBeenCalledTimes(2)
  })
})
