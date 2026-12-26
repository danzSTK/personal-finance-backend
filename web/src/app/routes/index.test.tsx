import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors'
import { AUTH_WINDOW_MESSAGES } from '@/features/auth/constants/auth.constants'
import { useAuthStore } from '@/features/auth/stores/auth.store'
import type { User } from '@/features/auth/types'
import { AppRoutes } from './index'

const { fetchCurrentUserMock } = vi.hoisted(() => ({
  fetchCurrentUserMock: vi.fn<() => Promise<User>>(),
}))

vi.mock('@/features/auth/api/queries', () => ({
  fetchCurrentUser: fetchCurrentUserMock,
}))

vi.mock('@/features/auth/components/templates/LoginPage', () => ({
  LoginPage: ({ mode }: { mode: string }) => (
    <>
      <p>login-page:{mode}</p>
      <button onClick={() => useAuthStore.getState().setAuth(ACTIVE_USER)}>
        entrar
      </button>
      <button
        onClick={() =>
          useAuthStore.getState().setAuth({
            ...ACTIVE_USER,
            status: 'PENDING_EMAIL_VERIFICATION',
          })
        }
      >
        entrar pendente
      </button>
    </>
  ),
}))

vi.mock('@/features/auth/components/templates/DashboardPage', () => ({
  DashboardPage: () => <p>dashboard-page</p>,
}))

vi.mock('@/features/auth/components/templates/SettingsLayout', () => ({
  SettingsLayout: () => <p>settings-layout</p>,
}))

vi.mock('@/features/auth/components/pages/SettingsOverviewPage', () => ({
  SettingsOverviewPage: () => <p>settings-overview</p>,
}))

vi.mock('@/features/auth/components/pages/SettingsAccountPage', () => ({
  SettingsAccountPage: () => <p>settings-account</p>,
}))

vi.mock('@/features/auth/components/pages/SettingsSecurityPage', () => ({
  SettingsSecurityPage: () => <p>settings-security</p>,
}))

vi.mock('@/features/auth/components/pages/SettingsNotificationsPage', () => ({
  SettingsNotificationsPage: () => <p>settings-notifications</p>,
}))

vi.mock('@/features/auth/components/pages/SettingsPreferencesPage', () => ({
  SettingsPreferencesPage: () => <p>settings-preferences</p>,
}))

vi.mock('@/features/auth/components/pages/EmailVerificationPage', () => ({
  EmailVerificationPage: () => <p>email-verification</p>,
}))

vi.mock(
  '@/features/auth/components/pages/PendingEmailVerificationPage',
  () => ({
    PendingEmailVerificationPage: () => <p>pending-email-verification</p>,
  })
)

vi.mock('@/features/accounts/components/pages/AccountsPage', () => ({
  AccountsPage: () => <p>accounts-page</p>,
}))

vi.mock('@/features/categories/components/pages/CategoriesPage', () => ({
  CategoriesPage: () => <p>categories-page</p>,
}))

vi.mock('@/features/transactions/components/pages/TransactionsPage', () => ({
  TransactionsPage: () => <p>transactions-page</p>,
}))

vi.mock('@/app/pages/BudgetsRoutePage', () => ({
  BudgetsRoutePage: () => {
    const location = useLocation()
    return <p>budgets-page:{location.pathname + location.search}</p>
  },
}))

vi.mock('@/app/pages/FiscalNotesRoutePage', () => ({
  FiscalNotesRoutePage: () => <p>fiscal-notes-page</p>,
}))

vi.mock('@/app/pages/NotificationsRoutePage', () => ({
  NotificationsRoutePage: () => <p>notifications-page</p>,
}))

vi.mock('@/features/auth/components/templates/AuthCallbackPage', () => ({
  AuthCallbackPage: () => <p>auth-callback-page</p>,
}))

vi.mock(
  '@/features/auth/components/templates/LinkProviderCallbackPage',
  () => ({
    LinkProviderCallbackPage: () => <p>link-provider-callback-page</p>,
  })
)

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
  providers: [{ provider: 'EMAIL', linkedAt: '2026-01-01T00:00:00.000Z' }],
}

const createHttpError = (
  statusCode: number,
  code: string,
  headers?: Record<string, string>
) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    headers,
    data: {
      statusCode,
      code,
      message: 'Service temporarily unavailable.',
      path: '/users/me',
      timestamp: '2026-12-16T12:00:00.000Z',
      details: null,
    },
  },
})

function LocationProbe() {
  const location = useLocation()

  return (
    <output data-testid="current-location">
      {location.pathname + location.search}
    </output>
  )
}

const renderAppRoutes = (initialEntry: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>
  )

describe('AppRoutes — boot da sessão com 503 DATABASE_UNAVAILABLE', () => {
  beforeEach(() => {
    fetchCurrentUserMock.mockReset()
    useAuthStore.getState().clearAuth()
    sessionStorage.clear()
    document.title = ''
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('exibe ServiceUnavailableScreen in-place sem limpar auth nem redirecionar quando o boot recebe 503 DATABASE_UNAVAILABLE e recupera ao tentar novamente', async () => {
    vi.useFakeTimers()
    useAuthStore.getState().setAuth(ACTIVE_USER)

    fetchCurrentUserMock
      .mockRejectedValueOnce(
        createHttpError(503, API_ERROR_CODES.databaseUnavailable, {
          'retry-after': '5',
        })
      )
      .mockResolvedValueOnce(ACTIVE_USER)

    renderAppRoutes('/budgets?month=2026-12')

    await act(async () => {
      await Promise.resolve()
    })

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Serviço temporariamente indisponível')
    expect(document.body.textContent ?? '').not.toMatch(
      /503|DATABASE_UNAVAILABLE|PostgreSQL|banco|servidor|\bAPI\b/i
    )
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().user).toEqual(ACTIVE_USER)
    expect(screen.getByTestId('current-location')).toHaveTextContent(
      '/budgets?month=2026-12'
    )
    expect(screen.queryByText('login-page:sign-in')).not.toBeInTheDocument()
    expect(document.title).toBe('Danfy | Serviço indisponível')

    expect(screen.getByRole('button', { name: 'Aguarde 5s' })).toBeDisabled()

    for (let i = 0; i < 5; i += 1) {
      act(() => {
        vi.advanceTimersByTime(1000)
      })
    }

    const retryButton = screen.getByRole('button', { name: 'Tentar novamente' })
    expect(retryButton).toBeEnabled()

    await act(async () => {
      fireEvent.click(retryButton)
      await Promise.resolve()
    })

    expect(
      screen.getByText('budgets-page:/budgets?month=2026-12')
    ).toBeInTheDocument()
    expect(screen.getByTestId('current-location')).toHaveTextContent(
      '/budgets?month=2026-12'
    )
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(document.title).toBe('Danfy | Orçamentos')
    expect(fetchCurrentUserMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['sem resposta da API', { isAxiosError: true, message: 'Network Error' }],
    ['com 502 do proxy', { isAxiosError: true, response: { status: 502 } }],
  ])(
    'mantém sessão e URL quando o boot fica %s e recupera ao tentar novamente',
    async (_, error) => {
      useAuthStore.getState().setAuth(ACTIVE_USER)
      fetchCurrentUserMock
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(ACTIVE_USER)

      renderAppRoutes('/budgets?month=2026-12')

      fireEvent.click(
        await screen.findByRole('button', { name: 'Tentar novamente' })
      )

      expect(
        await screen.findByText('budgets-page:/budgets?month=2026-12')
      ).toBeInTheDocument()
      expect(useAuthStore.getState().isAuthenticated).toBe(true)
    }
  )

  it('leva à página pedida, com query, depois do login', async () => {
    fetchCurrentUserMock.mockRejectedValueOnce(
      createHttpError(401, API_ERROR_CODES.unauthorized)
    )
    renderAppRoutes('/budgets?month=2026-11')

    fireEvent.click(await screen.findByRole('button', { name: 'entrar' }))

    expect(
      await screen.findByText('budgets-page:/budgets?month=2026-11')
    ).toBeInTheDocument()
  })

  it('prioriza a verificação de e-mail sobre a página pedida', async () => {
    fetchCurrentUserMock.mockRejectedValueOnce(
      createHttpError(401, API_ERROR_CODES.unauthorized)
    )
    renderAppRoutes('/budgets?month=2026-11')

    fireEvent.click(
      await screen.findByRole('button', { name: 'entrar pendente' })
    )

    expect(
      await screen.findByText('pending-email-verification')
    ).toBeInTheDocument()
  })

  it('leva ao painel quando o login foi aberto diretamente', async () => {
    fetchCurrentUserMock.mockRejectedValueOnce(
      createHttpError(401, API_ERROR_CODES.unauthorized)
    )
    renderAppRoutes('/sign-in')

    fireEvent.click(await screen.findByRole('button', { name: 'entrar' }))

    expect(await screen.findByText('dashboard-page')).toBeInTheDocument()
  })

  it('limpa auth e navega para /sign-in quando o boot inicial falha com 401', async () => {
    useAuthStore.getState().setAuth(ACTIVE_USER)
    fetchCurrentUserMock.mockRejectedValueOnce(
      createHttpError(401, API_ERROR_CODES.unauthorized)
    )

    renderAppRoutes('/budgets?month=2026-12')

    await waitFor(() => {
      expect(screen.getByText('login-page:sign-in')).toBeInTheDocument()
    })

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().user).toBeNull()
    expect(screen.getByTestId('current-location')).toHaveTextContent('/sign-in')
  })

  it('limpa auth e navega para /sign-in quando o retry após 503 responde 401', async () => {
    useAuthStore.getState().setAuth(ACTIVE_USER)
    fetchCurrentUserMock
      .mockRejectedValueOnce(
        createHttpError(503, API_ERROR_CODES.databaseUnavailable)
      )
      .mockRejectedValueOnce(createHttpError(401, API_ERROR_CODES.unauthorized))

    renderAppRoutes('/budgets?month=2026-12')

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Tentar novamente' })
      ).toBeEnabled()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => {
      expect(screen.getByText('login-page:sign-in')).toBeInTheDocument()
    })

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().user).toBeNull()
    expect(screen.getByTestId('current-location')).toHaveTextContent('/sign-in')
  })

  it('preserva sessão e exibe ServiceUnavailableScreen se revalidação de verificação de e-mail receber 503', async () => {
    useAuthStore.getState().setAuth(ACTIVE_USER)
    fetchCurrentUserMock
      .mockResolvedValueOnce(ACTIVE_USER)
      .mockRejectedValueOnce(
        createHttpError(503, API_ERROR_CODES.databaseUnavailable)
      )

    renderAppRoutes('/budgets?month=2026-12')

    await waitFor(() => {
      expect(
        screen.getByText('budgets-page:/budgets?month=2026-12')
      ).toBeInTheDocument()
    })

    act(() => {
      window.dispatchEvent(
        new Event(AUTH_WINDOW_MESSAGES.emailVerificationRequired)
      )
    })

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Serviço temporariamente indisponível'
      )
    })

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(screen.getByTestId('current-location')).toHaveTextContent(
      '/budgets?month=2026-12'
    )
    expect(document.title).toBe('Danfy | Serviço indisponível')
  })
})
