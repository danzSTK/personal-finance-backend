import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CHANGELOG_RELEASES } from '../../data/changelog.entries'
import { WhatsNewModal } from './WhatsNewModal'

describe('WhatsNewModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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

  it('exibe os destaques da v0.4.0, permite clicar no CTA e chama onDismiss + onNavigate', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    const onNavigate = vi.fn()

    render(
      <WhatsNewModal
        open
        release={CHANGELOG_RELEASES[0]}
        onDismiss={onDismiss}
        onNavigate={onNavigate}
      />
    )

    expect(
      screen.getByText(
        'Orçamentos mensais com Saldo Livre, subcategorias e modo privacidade'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Novidades • v0.4.0')).toBeInTheDocument()
    expect(screen.getByText('1 de 4')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: /Criar meus orçamentos/i })
    )

    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith('/budgets')
  })

  it('navega entre destaques pelo footer enxuto e fecha ao clicar em Entendi no último destaque', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()

    render(
      <WhatsNewModal
        open
        release={CHANGELOG_RELEASES[0]}
        onDismiss={onDismiss}
        onNavigate={vi.fn()}
      />
    )

    expect(
      screen.queryByRole('button', { name: 'Destaque anterior' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Próximo/i }))
    expect(screen.getByText('2 de 4')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Destaque anterior' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Próximo/i }))
    expect(screen.getByText('3 de 4')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Próximo/i }))
    expect(screen.getByText('4 de 4')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Entendi/i }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('permite abrir todas as notificações a partir do modal', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    const onNavigate = vi.fn()

    render(
      <WhatsNewModal
        open
        release={CHANGELOG_RELEASES[0]}
        onDismiss={onDismiss}
        onNavigate={onNavigate}
      />
    )

    await user.click(
      screen.getByRole('button', { name: /Ver todas as notificações/i })
    )

    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith('/notifications')
  })
})
