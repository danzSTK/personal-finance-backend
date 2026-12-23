import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  TransactionsEmptyState,
  TransactionsErrorState,
} from './TransactionsStatePanels'

describe('TransactionsEmptyState', () => {
  it('mantém o tom no ícone e remove fundo e borda do contêiner', () => {
    const { container } = render(
      <TransactionsEmptyState
        view="EXPENSE"
        hasFilters={false}
        onClearFilters={() => undefined}
      />
    )

    const panel = container.firstElementChild
    const icon = panel?.querySelector('span')

    expect(
      screen.getByRole('heading', { name: 'Nenhuma despesa no período' })
    ).toBeInTheDocument()
    expect(panel).not.toHaveClass('border')
    expect(panel).not.toHaveClass('border-state-expense')
    expect(panel).not.toHaveClass('bg-state-expense/10')
    expect(icon).toHaveClass('bg-state-expense/10', 'text-state-expense')
  })
})

describe('TransactionsErrorState', () => {
  it('renderiza copy específica para 422 AGGREGATE_AMOUNT_OUT_OF_RANGE sem botão de retry', () => {
    const aggregateError = {
      isAxiosError: true,
      response: {
        status: 422,
        data: {
          statusCode: 422,
          code: 'AGGREGATE_AMOUNT_OUT_OF_RANGE',
          message: 'raw aggregate overflow error',
          path: '/transactions',
          timestamp: '2026-12-22T12:00:00.000Z',
          details: null,
        },
      },
    }

    render(
      <TransactionsErrorState error={aggregateError} onRetry={vi.fn()} />
    )

    expect(
      screen.getByText('Não foi possível calcular os totais')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto.'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText('raw aggregate overflow error')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /tentar novamente/i })
    ).not.toBeInTheDocument()
  })

  it('renderiza botão Tentar novamente para erro transitório 500 e dispara onRetry ao clicar', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    const transientError = {
      isAxiosError: true,
      response: {
        status: 500,
        data: {
          statusCode: 500,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'raw server error',
          path: '/transactions',
          timestamp: '2026-12-22T12:00:00.000Z',
          details: null,
        },
      },
    }

    render(<TransactionsErrorState error={transientError} onRetry={onRetry} />)

    const retryButton = screen.getByRole('button', {
      name: /tentar novamente/i,
    })
    expect(retryButton).toBeInTheDocument()

    await user.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
