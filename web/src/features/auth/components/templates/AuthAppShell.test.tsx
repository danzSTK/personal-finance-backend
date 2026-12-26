import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { api } from '../../api/auth.api'
import { AUTH_ROUTES, AUTH_USER_STATUS } from '../../constants/auth.constants'
import { useAuthStore } from '../../stores/auth.store'
import type { User } from '../../types'
import { AuthAppShell } from './AuthAppShell'

vi.mock('../../api/auth.api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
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
  lastChangelogSeenAt: '2026-12-10T00:00:00.000Z',
  providers: [{ provider: 'EMAIL', linkedAt: '2026-08-26T00:00:00.000Z' }],
}

function LocationPathname() {
  const location = useLocation()
  return <div data-testid="location-pathname">{location.pathname}</div>
}

const renderShell = (
  activeSection:
    | 'dashboard'
    | 'budgets'
    | 'accounts'
    | 'fiscal-notes'
    | 'notifications' = 'dashboard',
  initialEntry = '/dashboard'
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  {children}
                  <LocationPathname />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
  }

  return render(
    <AuthAppShell
      activeSection={activeSection}
      title="Notas fiscais"
      subtitle="NFC-e e histórico de compras"
    >
      <div>Conteúdo da página</div>
    </AuthAppShell>,
    { wrapper: Wrapper }
  )
}

describe('AuthAppShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
    window.sessionStorage.clear()
    vi.mocked(api.get).mockResolvedValue({ data: mockUser })
    vi.mocked(api.post).mockResolvedValue({
      data: {
        object: 'user.changelog_seen',
        lastChangelogSeenAt: '2026-12-10T00:00:00.000Z',
      },
    })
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
    window.sessionStorage.clear()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('renderiza Orçamentos e Contas na sidebar desktop e navega para /budgets e /accounts', async () => {
    const user = userEvent.setup()
    renderShell('dashboard', AUTH_ROUTES.dashboard)

    const sidebar = screen.getByRole('complementary')
    const budgetsButton = within(sidebar).getByRole('button', {
      name: 'Orçamentos',
    })
    const accountsButton = within(sidebar).getByRole('button', {
      name: 'Contas',
    })

    expect(budgetsButton).toBeInTheDocument()
    expect(
      within(sidebar).getByText('Limites e saldo livre')
    ).toBeInTheDocument()
    expect(accountsButton).toBeInTheDocument()
    expect(within(sidebar).getByText('Carteiras e bancos')).toBeInTheDocument()

    await user.click(budgetsButton)
    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.budgets
    )

    await user.click(accountsButton)
    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.accounts
    )
  })

  it('renderiza o item Notas fiscais na sidebar desktop e navega para /fiscal-notes', async () => {
    const user = userEvent.setup()
    renderShell('dashboard', AUTH_ROUTES.dashboard)

    const sidebar = screen.getByRole('complementary')
    const sidebarButton = within(sidebar).getByRole('button', {
      name: 'Notas fiscais',
    })
    expect(sidebarButton).toBeInTheDocument()
    expect(within(sidebar).getByText('NFC-e e compras')).toBeInTheDocument()

    await user.click(sidebarButton)

    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.fiscalNotes
    )
  })

  it('substitui Contas por Orçamentos na barra mobile e destaca Orçamentos (sem destacar Mais) quando activeSection é budgets', async () => {
    const user = userEvent.setup()
    renderShell('budgets', AUTH_ROUTES.budgets)

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação principal',
    })
    expect(
      within(mobileNav).getByRole('button', { name: 'Principal' })
    ).toBeInTheDocument()
    expect(
      within(mobileNav).getByRole('button', { name: 'Transações' })
    ).toBeInTheDocument()

    const budgetsButton = within(mobileNav).getByRole('button', {
      name: 'Orçamentos',
    })
    expect(budgetsButton).toBeInTheDocument()
    expect(budgetsButton).toHaveAttribute('aria-current', 'page')
    expect(
      within(mobileNav).queryByRole('button', { name: 'Contas' })
    ).not.toBeInTheDocument()

    const moreButton = within(mobileNav).getByRole('button', { name: 'Mais' })
    expect(moreButton).not.toHaveAttribute('aria-current', 'page')

    await user.click(budgetsButton)
    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.budgets
    )
  })

  it('destaca Mais quando activeSection é accounts e posiciona Contas no topo do sheet Mais', async () => {
    const user = userEvent.setup()
    renderShell('accounts', AUTH_ROUTES.accounts)

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação principal',
    })
    const moreButton = within(mobileNav).getByRole('button', { name: 'Mais' })
    expect(moreButton).toHaveAttribute('aria-current', 'page')

    await user.click(moreButton)

    const dialog = await screen.findByRole('dialog')
    const accountsMenuItem = within(dialog).getByRole('button', {
      name: /Contas/i,
    })
    const notificationsMenuItem = within(dialog).getByRole('button', {
      name: /Notificações/i,
    })
    const fiscalNotesMenuItem = within(dialog).getByRole('button', {
      name: /Notas fiscais/i,
    })
    const categoriesMenuItem = within(dialog).getByRole('button', {
      name: /Categorias/i,
    })
    const menuButtons = within(dialog).getAllByRole('button')

    expect(accountsMenuItem).toHaveAttribute('aria-current', 'page')
    expect(menuButtons.indexOf(accountsMenuItem)).toBeLessThan(
      menuButtons.indexOf(notificationsMenuItem)
    )
    expect(menuButtons.indexOf(notificationsMenuItem)).toBeLessThan(
      menuButtons.indexOf(fiscalNotesMenuItem)
    )
    expect(menuButtons.indexOf(fiscalNotesMenuItem)).toBeLessThan(
      menuButtons.indexOf(categoriesMenuItem)
    )

    await user.click(accountsMenuItem)
    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.accounts
    )
  })

  it('mantém os 5 slots na barra mobile, destaca Mais quando activeSection é fiscal-notes e exibe Contas, Notificações e Notas fiscais no sheet Mais', async () => {
    const user = userEvent.setup()
    renderShell('fiscal-notes', AUTH_ROUTES.fiscalNotes)

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação principal',
    })
    expect(
      within(mobileNav).getByRole('button', { name: 'Principal' })
    ).toBeInTheDocument()
    expect(
      within(mobileNav).getByRole('button', { name: 'Transações' })
    ).toBeInTheDocument()
    expect(
      within(mobileNav).getByRole('button', { name: 'Orçamentos' })
    ).toBeInTheDocument()
    expect(
      within(mobileNav).queryByRole('button', { name: 'Contas' })
    ).not.toBeInTheDocument()

    const moreButton = within(mobileNav).getByRole('button', { name: 'Mais' })
    expect(moreButton).toHaveAttribute('aria-current', 'page')

    await user.click(moreButton)

    const dialog = await screen.findByRole('dialog')
    const menuButtons = within(dialog).getAllByRole('button')
    const accountsMenuItem = within(dialog).getByRole('button', {
      name: /Contas/i,
    })
    const notificationsMenuItem = within(dialog).getByRole('button', {
      name: /Notificações/i,
    })
    const fiscalNotesMenuItem = within(dialog).getByRole('button', {
      name: /Notas fiscais/i,
    })
    const categoriesMenuItem = within(dialog).getByRole('button', {
      name: /Categorias/i,
    })

    expect(accountsMenuItem).toBeInTheDocument()
    expect(menuButtons.indexOf(accountsMenuItem)).toBeLessThan(
      menuButtons.indexOf(notificationsMenuItem)
    )
    expect(notificationsMenuItem).toBeInTheDocument()
    expect(menuButtons.indexOf(notificationsMenuItem)).toBeLessThan(
      menuButtons.indexOf(fiscalNotesMenuItem)
    )
    expect(fiscalNotesMenuItem).toBeInTheDocument()
    expect(menuButtons.indexOf(fiscalNotesMenuItem)).toBeLessThan(
      menuButtons.indexOf(categoriesMenuItem)
    )
    expect(
      within(dialog).getByText('NFC-e e histórico de compras')
    ).toBeInTheDocument()
  })

  it('abre o popup automático da v0.4.0 para usuário ACTIVE com novidades não lidas e dispara POST /users/me/changelog-seen ao fechar', async () => {
    const user = userEvent.setup()
    const unreadUser: User = {
      ...mockUser,
      lastChangelogSeenAt: '2026-11-27T00:00:00.000Z',
    }
    vi.mocked(api.get).mockResolvedValue({ data: unreadUser })
    useAuthStore.setState({ user: unreadUser, isAuthenticated: true })

    renderShell('dashboard', AUTH_ROUTES.dashboard)

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(
        'Orçamentos mensais com Saldo Livre, subcategorias e modo privacidade'
      )
    ).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole('button', { name: /Ver todas as notificações/i })
    )

    expect(api.post).toHaveBeenCalledWith('/users/me/changelog-seen')
    expect(screen.getByTestId('location-pathname')).toHaveTextContent(
      AUTH_ROUTES.notifications
    )
  })

  it('não abre popup automático para usuário com email pendente', () => {
    const pendingUser: User = {
      ...mockUser,
      status: AUTH_USER_STATUS.pendingEmailVerification,
      lastChangelogSeenAt: null,
    }
    vi.mocked(api.get).mockResolvedValue({ data: pendingUser })
    useAuthStore.setState({ user: pendingUser, isAuthenticated: true })

    renderShell('dashboard', AUTH_ROUTES.dashboard)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('não abre popup automático quando o usuário já está em /notifications', () => {
    const unreadActiveUser: User = {
      ...mockUser,
      status: AUTH_USER_STATUS.active,
      lastChangelogSeenAt: '2026-11-27T00:00:00.000Z',
    }
    vi.mocked(api.get).mockResolvedValue({ data: unreadActiveUser })
    useAuthStore.setState({ user: unreadActiveUser, isAuthenticated: true })

    renderShell('notifications', AUTH_ROUTES.notifications)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exibe a alternância de privacidade dentro do menu de perfil da sidebar desktop (expandida e recolhida), alterna isHidden e fecha o menu', async () => {
    const user = userEvent.setup()
    renderShell('dashboard', AUTH_ROUTES.dashboard)

    const sidebar = screen.getByRole('complementary')
    expect(
      within(sidebar).queryByRole('button', {
        name: /Ocultar valores|Mostrar valores/i,
      })
    ).not.toBeInTheDocument()

    const profileTrigger = within(sidebar).getByRole('button', {
      name: 'Abrir menu de perfil de Danfy User',
    })
    await user.click(profileTrigger)

    const hideButton = within(sidebar).getByRole('button', {
      name: 'Ocultar valores',
    })
    expect(hideButton).toHaveAttribute('aria-pressed', 'false')
    expect(
      within(sidebar).getByRole('button', { name: 'Configurações' })
    ).toBeInTheDocument()
    expect(
      within(sidebar).getByRole('button', { name: 'Sair' })
    ).toBeInTheDocument()

    await user.click(hideButton)

    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
    expect(
      within(sidebar).queryByRole('button', {
        name: /Ocultar valores|Mostrar valores/i,
      })
    ).not.toBeInTheDocument()
    expect(profileTrigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(
      within(sidebar).getByRole('button', { name: 'Recolher menu lateral' })
    )
    await user.click(
      within(sidebar).getByRole('button', {
        name: 'Abrir menu de perfil de Danfy User',
      })
    )

    const showButton = within(sidebar).getByRole('button', {
      name: 'Mostrar valores',
    })
    expect(showButton).toHaveAttribute('aria-pressed', 'true')

    await user.click(showButton)

    expect(useMoneyPrivacyStore.getState().isHidden).toBe(false)
    expect(
      within(sidebar).queryByRole('button', {
        name: /Ocultar valores|Mostrar valores/i,
      })
    ).not.toBeInTheDocument()
  })

  it('exibe o item de alternância rápida de privacidade no sheet Mais antes de Configurações e fecha o sheet ao clicar', async () => {
    const user = userEvent.setup()
    renderShell('dashboard', AUTH_ROUTES.dashboard)

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação principal',
    })
    await user.click(within(mobileNav).getByRole('button', { name: 'Mais' }))

    const dialog = await screen.findByRole('dialog')
    const menuButtons = within(dialog).getAllByRole('button')
    const privacyMenuItem = within(dialog).getByRole('button', {
      name: /Ocultar valores/i,
    })
    const settingsMenuItem = within(dialog).getByRole('button', {
      name: /Configurações/i,
    })

    expect(privacyMenuItem).toHaveTextContent(
      'Ativar privacidade de valores neste dispositivo'
    )
    expect(menuButtons.indexOf(privacyMenuItem)).toBeLessThan(
      menuButtons.indexOf(settingsMenuItem)
    )

    await user.click(privacyMenuItem)

    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(within(mobileNav).getByRole('button', { name: 'Mais' }))

    const reopenedDialog = await screen.findByRole('dialog')
    const showValuesMenuItem = within(reopenedDialog).getByRole('button', {
      name: /Mostrar valores/i,
    })
    expect(showValuesMenuItem).toHaveTextContent(
      'Valores monetários ocultos neste dispositivo'
    )
  })
})
