import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CHANGELOG_RELEASES } from '../../data/changelog.entries'
import type { ChangelogUserSnapshot } from '../../types/notifications.types'
import { NotificationsPage } from './NotificationsPage'

const activeUserWithUnread: ChangelogUserSnapshot = {
  id: 'user-1',
  status: 'ACTIVE',
  createdAt: '2026-10-01T00:00:00.000Z',
  lastChangelogSeenAt: '2026-12-02T16:00:00.000Z',
}

describe('NotificationsPage', () => {
  it('marca automaticamente como lido ao abrir, preserva selo Novo durante a visita e renderiza v0.4.0 em destaque e histórico', () => {
    const onMarkAllSeen = vi.fn()
    const onNavigate = vi.fn()

    const { rerender } = render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsPage
          user={activeUserWithUnread}
          releases={CHANGELOG_RELEASES}
          isMarkingSeen={false}
          markSeenError={null}
          onMarkAllSeen={onMarkAllSeen}
          onNavigate={onNavigate}
        />
      </MemoryRouter>
    )

    const v040Header = document
      .getElementById('release-v0-4-0')!
      .querySelector('header')!
    const v030Header = document
      .getElementById('release-v0-3-0')!
      .querySelector('header')!
    const v020Section = document.getElementById('release-v0-2-0')!
    const v010Section = document.getElementById('release-v0-1-0')!

    expect(onMarkAllSeen).toHaveBeenCalledTimes(1)
    expect(within(v040Header).getByText('v0.4.0')).toBeInTheDocument()
    expect(within(v040Header).getByText('Novo')).toBeInTheDocument()
    expect(within(v030Header).getByText('v0.3.0')).toBeInTheDocument()
    expect(within(v030Header).queryByText('Novo')).not.toBeInTheDocument()
    expect(within(v020Section).getByText('v0.2.0')).toBeInTheDocument()
    expect(within(v010Section).getByText('v0.1.0')).toBeInTheDocument()

    // Mesmo após o backend responder com lastChangelogSeenAt atualizado, o selo Novo
    // permanece visível na visita atual graças ao snapshot initialCutoffMs.
    rerender(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsPage
          user={{
            ...activeUserWithUnread,
            lastChangelogSeenAt: '2026-12-10T00:00:00.000Z',
          }}
          releases={CHANGELOG_RELEASES}
          isMarkingSeen={false}
          markSeenError={null}
          onMarkAllSeen={onMarkAllSeen}
          onNavigate={onNavigate}
        />
      </MemoryRouter>
    )

    const pageHeader = screen
      .getByRole('heading', { name: 'Notificações e novidades' })
      .closest('header')!

    expect(onMarkAllSeen).toHaveBeenCalledTimes(1)
    expect(within(v040Header).getByText('Novo')).toBeInTheDocument()
    expect(within(pageHeader).getByText('Tudo em dia')).toBeInTheDocument()
  })

  it('exibe alerta inline e botão manual Marcar tudo como lido para retry em caso de falha', async () => {
    const user = userEvent.setup()
    const onMarkAllSeen = vi.fn()

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsPage
          user={activeUserWithUnread}
          releases={CHANGELOG_RELEASES}
          isMarkingSeen={false}
          markSeenError={{ isAxiosError: true, message: 'Network Error' }}
          onMarkAllSeen={onMarkAllSeen}
          onNavigate={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    const markAllButton = screen.getByRole('button', {
      name: /Marcar tudo como lido/i,
    })
    await user.click(markAllButton)
    expect(onMarkAllSeen).toHaveBeenCalledTimes(2)
  })

  it('filtra por categoria e exibe estado vazio com botão Limpar filtros', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsPage
          user={{
            ...activeUserWithUnread,
            lastChangelogSeenAt: '2026-12-10T00:05:00.000Z',
          }}
          releases={CHANGELOG_RELEASES}
          isMarkingSeen={false}
          markSeenError={null}
          onMarkAllSeen={vi.fn()}
          onNavigate={vi.fn()}
        />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Segurança' }))
    expect(document.getElementById('release-v0-4-0')).toBeInTheDocument()
    expect(document.getElementById('release-v0-1-0')).toBeInTheDocument()
    expect(document.getElementById('release-v0-3-0')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Correções' }))
    expect(
      screen.getByText('Nenhuma notificação encontrada')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Limpar filtros/i }))
    expect(document.getElementById('release-v0-4-0')).toBeInTheDocument()
    expect(document.getElementById('release-v0-3-0')).toBeInTheDocument()
  })

  it('mantém grid e cards em destaque restritos à largura do viewport no mobile (grid-cols-1 e min-w-0)', () => {
    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsPage
          user={{
            ...activeUserWithUnread,
            lastChangelogSeenAt: '2026-12-10T00:05:00.000Z',
          }}
          releases={CHANGELOG_RELEASES}
          isMarkingSeen={false}
          markSeenError={null}
          onMarkAllSeen={vi.fn()}
          onNavigate={vi.fn()}
        />
      </MemoryRouter>
    )

    const v040Section = document.getElementById('release-v0-4-0')!
    const highlightsGrid = v040Section.querySelector('div.mt-5.grid')!
    const highlightArticles = Array.from(
      highlightsGrid.querySelectorAll(':scope > article')
    )

    expect(v040Section).toHaveClass('min-w-0', 'max-w-full')
    expect(highlightsGrid).toHaveClass('grid-cols-1', 'min-w-0')
    expect(highlightArticles).toHaveLength(4)

    for (const article of highlightArticles) {
      expect(article).toHaveClass('min-w-0', 'max-w-full')
    }
  })
})
