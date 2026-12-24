import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SecuritySettings } from './SecuritySettings'

const authState = vi.hoisted(() => ({
  isLoading: false,
  status: 'ACTIVE' as 'ACTIVE' | 'PENDING_EMAIL_VERIFICATION',
  providers: [] as Array<{
    provider: 'EMAIL' | 'GOOGLE' | 'APPLE'
    linkedAt: string
  }>,
}))

const mutationState = vi.hoisted(() => ({
  mutate: vi.fn(),
  reset: vi.fn(),
}))

vi.mock('../../api/queries', () => ({
  useUser: () => ({
    data: authState.isLoading
      ? undefined
      : {
          id: 'user-id',
          email: 'user@danfy.test',
          status: authState.status,
          providers: authState.providers,
        },
    isLoading: authState.isLoading,
    error: null,
    refetch: vi.fn(),
  }),
  useSessions: () => ({
    data: [
      {
        jti: 'session-1',
        browser: 'Chrome',
        os: 'Linux',
        device: 'Notebook Danfy',
        ip: '127.0.0.1',
        location: 'São Paulo',
        loginAt: '2026-08-12T12:00:00.000Z',
        isCurrent: true,
      },
    ],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  usePasswordChangeStatus: () => ({
    data: {
      status: true,
      retryAfterSeconds: null,
      retryAtMs: null,
    },
    error: null,
    isPending: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}))

vi.mock('../../api/mutations', () => ({
  useChangePassword: () => ({
    mutate: mutationState.mutate,
    reset: mutationState.reset,
    error: null,
    isPending: false,
  }),
  useLinkEmail: () => ({
    mutate: mutationState.mutate,
    error: null,
    isPending: false,
  }),
  useRevokeSession: () => ({
    mutate: mutationState.mutate,
  }),
}))

vi.mock('../../api/auth.api', () => ({
  api: { defaults: { baseURL: 'http://localhost:3000' } },
}))

const renderSecuritySettings = () => {
  const queryClient = new QueryClient()

  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <SecuritySettings />
      </QueryClientProvider>
    </MemoryRouter>
  )
}

describe('disponibilidade de alteração de senha', () => {
  beforeEach(() => {
    authState.isLoading = false
    authState.status = 'ACTIVE'
    authState.providers = []
    vi.clearAllMocks()
  })

  it('mostra a ação para provider EMAIL', () => {
    authState.providers = [
      { provider: 'EMAIL', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.getByRole('button', { name: 'Alterar senha' })
    ).toBeInTheDocument()
  })

  it('mostra a ação para EMAIL e GOOGLE vinculados', () => {
    authState.providers = [
      { provider: 'EMAIL', linkedAt: '2026-08-12T12:00:00.000Z' },
      { provider: 'GOOGLE', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.getByRole('button', { name: 'Alterar senha' })
    ).toBeInTheDocument()
  })

  it('não mostra a ação para conta somente GOOGLE', () => {
    authState.providers = [
      { provider: 'GOOGLE', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.queryByRole('button', { name: 'Alterar senha' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Vincular email' })
    ).toBeInTheDocument()
  })

  it('não exibe ações de provider durante o carregamento', () => {
    authState.isLoading = true

    renderSecuritySettings()

    expect(screen.getByText('Sincronizando métodos...')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Alterar senha' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Vincular email' })
    ).not.toBeInTheDocument()
  })

  it('mostra Vincular Google e alterar senha para usuário ativo com EMAIL', () => {
    authState.providers = [
      { provider: 'EMAIL', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.getByRole('button', { name: 'Vincular Google' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Alterar senha' })
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Confirme seu e-mail para vincular/)
    ).not.toBeInTheDocument()
  })

  it('oculta ações de vínculo e senha para usuário pendente, orienta a verificar e mantém sessões', () => {
    authState.status = 'PENDING_EMAIL_VERIFICATION'
    authState.providers = [
      { provider: 'EMAIL', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.queryByRole('button', { name: 'Vincular Google' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Alterar senha' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Vincular email' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(
        'Confirme seu e-mail para vincular métodos de login ou alterar a senha.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Verificar e-mail' })
    ).toHaveAttribute('href', '/email-verification-pending')
    expect(screen.getByText('Vinculado')).toBeInTheDocument()
    expect(screen.getByText('Não vinculado')).toBeInTheDocument()
    expect(screen.getAllByText('Notebook Danfy').length).toBeGreaterThan(0)
  })

  it('não oferece vínculo de email para usuário pendente sem provider EMAIL', () => {
    authState.status = 'PENDING_EMAIL_VERIFICATION'
    authState.providers = [
      { provider: 'GOOGLE', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    renderSecuritySettings()

    expect(
      screen.queryByRole('button', { name: 'Vincular email' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Verificar e-mail' })
    ).toBeInTheDocument()
  })

  it('desabilita Vincular Google após iniciar o vínculo e reabilita ao voltar pelo bfcache', () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    authState.providers = [
      { provider: 'EMAIL', linkedAt: '2026-08-12T12:00:00.000Z' },
    ]

    try {
      renderSecuritySettings()

      const button = screen.getByRole('button', { name: 'Vincular Google' })
      fireEvent.click(button)

      expect(assign).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledWith(
        'http://localhost:3000/auth/providers/link/google'
      )
      expect(button).toBeDisabled()

      fireEvent(
        window,
        new PageTransitionEvent('pageshow', { persisted: true })
      )
      expect(button).toBeEnabled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
