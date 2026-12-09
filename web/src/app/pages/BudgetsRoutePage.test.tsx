import type { PropsWithChildren } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BudgetsRoutePage } from './BudgetsRoutePage'

vi.mock('@/features/auth/components/templates/AuthAppShell', () => ({
  AuthAppShell: ({
    activeSection,
    title,
    children,
  }: PropsWithChildren<{ activeSection: string; title: string }>) => (
    <div
      data-testid="auth-app-shell"
      data-active-section={activeSection}
      data-title={title}
    >
      {children}
    </div>
  ),
}))

vi.mock('@/features/budgets', () => ({
  BudgetsPage: () => <div data-testid="budgets-page">Página de Orçamentos</div>,
}))

describe('BudgetsRoutePage', () => {
  it('renderiza BudgetsPage dentro do AuthAppShell com activeSection budgets', () => {
    render(<BudgetsRoutePage />)

    const shell = screen.getByTestId('auth-app-shell')
    expect(shell).toHaveAttribute('data-active-section', 'budgets')
    expect(shell).toHaveAttribute('data-title', 'Orçamentos')
    expect(screen.getByTestId('budgets-page')).toBeInTheDocument()
  })
})
