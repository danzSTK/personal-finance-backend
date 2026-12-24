import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors/apiErrorCodes'
import { api } from '../../api/auth.api'
import { useAuthStore } from '../../stores/auth.store'
import { EmailVerificationPage } from './EmailVerificationPage'

vi.mock('../../api/auth.api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const makeApiError = (code: string, statusCode: number) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    headers: {},
    data: {
      statusCode,
      code,
      message: 'mensagem técnica',
      path: '/auth/email-verification/confirm',
      timestamp: '2026-12-24T12:00:00.000Z',
      details:
        code === API_ERROR_CODES.validation
          ? { fields: [{ field: 'token', messages: ['token curto demais'] }] }
          : null,
    },
  },
})

const renderPage = (route: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )

  return render(<EmailVerificationPage />, { wrapper: Wrapper })
}

describe('EmailVerificationPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('explica o link incompleto sem pedir correção de campos nem nova tentativa', async () => {
    vi.mocked(api.post).mockRejectedValue(
      makeApiError(API_ERROR_CODES.validation, 400)
    )

    renderPage('/verification-email?token=abc')

    await userEvent.click(
      screen.getByRole('button', { name: /confirmar email/i })
    )

    expect(await screen.findByText('Este link está incompleto')).toBeVisible()
    expect(
      screen.getByText(
        'Abra o link inteiro que está no e-mail de confirmação ou peça um novo e-mail.'
      )
    ).toBeVisible()
    expect(screen.queryByText(/campos/i)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /tentar novamente/i })
    ).not.toBeInTheDocument()
  })

  it('mantém a copy de token expirado', async () => {
    vi.mocked(api.post).mockRejectedValue(
      makeApiError(API_ERROR_CODES.emailVerificationTokenExpired, 400)
    )

    renderPage('/verification-email?token=abcdefghijklmnopqrstuvwxyz')

    await userEvent.click(
      screen.getByRole('button', { name: /confirmar email/i })
    )

    expect(await screen.findByText('Este link expirou')).toBeVisible()
    expect(
      screen.queryByText('Este link está incompleto')
    ).not.toBeInTheDocument()
  })
})
