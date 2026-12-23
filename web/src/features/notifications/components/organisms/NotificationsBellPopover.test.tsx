import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CHANGELOG_RELEASES } from '../../data/changelog.entries'
import { NotificationsBellPopover } from './NotificationsBellPopover'

describe('NotificationsBellPopover', () => {
  it('abre o resumo sem disparar leitura automática, permite marcar tudo como lido e navegar para todas', async () => {
    const user = userEvent.setup()
    const onMarkAllSeen = vi.fn()
    const onNavigate = vi.fn()

    render(
      <NotificationsBellPopover
        releases={CHANGELOG_RELEASES}
        cutoffMs={Date.parse('2026-12-02T16:00:00.000Z')}
        unreadCount={1}
        isActive={false}
        isCollapsed={false}
        canMarkSeen
        isMarkingSeen={false}
        markSeenError={null}
        onMarkAllSeen={onMarkAllSeen}
        onNavigate={onNavigate}
      />
    )

    const trigger = screen.getByRole('button', {
      name: /Notificações \(1 nova\)/i,
    })
    await user.click(trigger)

    expect(onMarkAllSeen).not.toHaveBeenCalled()
    expect(screen.getByText('v0.4.0')).toBeInTheDocument()
    expect(screen.getByText('Novo')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: /Marcar tudo como lido/i })
    )
    expect(onMarkAllSeen).toHaveBeenCalledTimes(1)

    await user.click(
      screen.getByRole('button', { name: /Ver todas as notificações/i })
    )
    expect(onNavigate).toHaveBeenCalledWith('/notifications')
  })

  it('navega com deep link da release ao clicar em um item e exibe erro inline quando a sincronização falha', async () => {
    const user = userEvent.setup()
    const onNavigate = vi.fn()
    const onMarkAllSeen = vi.fn()

    render(
      <NotificationsBellPopover
        releases={CHANGELOG_RELEASES}
        cutoffMs={Date.parse('2026-12-02T16:00:00.000Z')}
        unreadCount={1}
        isActive={false}
        isCollapsed={false}
        canMarkSeen
        isMarkingSeen={false}
        markSeenError={{ isAxiosError: true, message: 'Network Error' }}
        onMarkAllSeen={onMarkAllSeen}
        onNavigate={onNavigate}
      />
    )

    await user.click(
      screen.getByRole('button', { name: /Notificações \(1 nova\)/i })
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: /Orçamentos mensais com Saldo Livre, subcategorias e modo privacidade/i,
      })
    )
    expect(onNavigate).toHaveBeenCalledWith('/notifications?release=v0-4-0')
  })
})
