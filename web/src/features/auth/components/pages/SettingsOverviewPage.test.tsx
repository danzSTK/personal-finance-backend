import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { AUTH_USER_STATUS } from '../../constants/auth.constants'
import { useAuthStore } from '../../stores/auth.store'
import type { User } from '../../types'
import { SettingsOverviewPage } from './SettingsOverviewPage'

vi.mock('../../api/queries', () => ({
  useUser: () => ({
    data: undefined,
    isLoading: false,
  }),
}))

const mockUser: User = {
  id: 'user-1',
  email: 'user@danfy.com',
  userName: 'danfyuser',
  avatarUrl: null,
  firstName: 'Danfy',
  lastName: 'User',
  status: AUTH_USER_STATUS.active,
  createdAt: '2026-08-26T00:00:00.000Z',
  updatedAt: '2026-08-26T00:00:00.000Z',
  providers: [{ provider: 'EMAIL', linkedAt: '2026-08-26T00:00:00.000Z' }],
}

const renderSettingsOverview = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/settings']}>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }

  return render(<SettingsOverviewPage />, { wrapper: Wrapper })
}

describe('SettingsOverviewPage', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
    useAuthStore.setState({ user: mockUser, isAuthenticated: true })

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('exibe "Padrão" em Preferências do app quando a privacidade está desativada', () => {
    renderSettingsOverview()

    const preferencesLink = screen.getByRole('link', {
      name: /Preferências do app/i,
    })
    expect(preferencesLink).toHaveTextContent('Padrão')
  })

  it('exibe "Valores ocultos" quando isHidden é true e privacyLevel é "all"', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })
    renderSettingsOverview()

    const preferencesLink = screen.getByRole('link', {
      name: /Preferências do app/i,
    })
    expect(preferencesLink).toHaveTextContent('Valores ocultos')
  })

  it('exibe "Saldos ocultos" quando isHidden é true e privacyLevel é "balances"', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })
    renderSettingsOverview()

    const preferencesLink = screen.getByRole('link', {
      name: /Preferências do app/i,
    })
    expect(preferencesLink).toHaveTextContent('Saldos ocultos')
  })
})
