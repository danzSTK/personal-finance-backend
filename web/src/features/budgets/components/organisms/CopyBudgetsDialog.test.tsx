import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BudgetCopyResultResponse } from '../../types/budget.types'
import { CopyBudgetsDialog } from './CopyBudgetsDialog'

const mutationState = vi.hoisted(() => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  error: null as unknown,
  isPending: false,
}))

vi.mock('../../api/mutations', () => ({
  useCopyBudgets: () => ({
    mutate: mutationState.mutate,
    reset: mutationState.reset,
    error: mutationState.error,
    isPending: mutationState.isPending,
  }),
}))

describe('CopyBudgetsDialog', () => {
  beforeEach(() => {
    mutationState.mutate.mockReset()
    mutationState.reset.mockReset()
    mutationState.error = null
    mutationState.isPending = false
  })

  it('defaults source month to previous month, submits copy, and renders partial-skip report', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()

    const mockResult: BudgetCopyResultResponse = {
      object: 'budget.copy_result',
      sourceYearMonth: '2026-11',
      targetYearMonth: '2026-12',
      copiedCount: 2,
      skippedCount: 2,
      skippedExistingCount: 1,
      skippedArchivedCount: 0,
      skippedConflictCount: 1,
      copied: [
        {
          id: 'b-1',
          categoryId: 'cat-1',
          categoryDisplayName: 'Moradia',
          yearMonth: '2026-12',
          limitCents: 200000,
        },
        {
          id: 'b-2',
          categoryId: 'cat-2',
          categoryDisplayName: 'Transporte',
          yearMonth: '2026-12',
          limitCents: 40000,
        },
      ],
      skipped: [
        {
          categoryId: 'cat-3',
          categoryDisplayName: 'Alimentação',
          limitCents: 100000,
          reason: 'ALREADY_EXISTS',
          message: 'Já existe um orçamento para Alimentação em 12/2026.',
        },
        {
          categoryId: 'cat-4',
          categoryDisplayName: 'Delivery',
          limitCents: 70000,
          reason: 'PARENT_LIMIT_EXCEEDED',
          message: 'O limite ultrapassa o teto de Alimentação no destino.',
        },
      ],
    }

    mutationState.mutate.mockImplementation(
      (
        _dto: unknown,
        options?: { onSuccess?: (res: BudgetCopyResultResponse) => void }
      ) => {
        options?.onSuccess?.(mockResult)
      }
    )

    render(
      <CopyBudgetsDialog
        open={true}
        targetYearMonth="2026-12"
        onOpenChange={onOpenChange}
      />
    )

    expect(
      screen.getByRole('heading', { name: /copiar orçamentos/i })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /copiar orçamentos/i }))

    await waitFor(() => {
      expect(mutationState.mutate).toHaveBeenCalledWith(
        {
          sourceYearMonth: '2026-11',
          targetYearMonth: '2026-12',
        },
        expect.any(Object)
      )
    })

    expect(screen.getByText('Resultado da cópia')).toBeInTheDocument()
    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(
      screen.getByText('Já existe no mês de destino')
    ).toBeInTheDocument()
    expect(screen.getByText('Delivery')).toBeInTheDocument()
    expect(
      screen.getByText('Ultrapassa o teto da categoria principal')
    ).toBeInTheDocument()
    expect(
      screen.getByText('O limite ultrapassa o teto de Alimentação no destino.')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /concluir/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('blocks copying when source month matches target month', async () => {
    const user = userEvent.setup()

    render(
      <CopyBudgetsDialog
        open={true}
        targetYearMonth="2026-12"
        onOpenChange={vi.fn()}
      />
    )

    const pickerTrigger = screen.getByRole('button', {
      name: /selecionar mês de origem/i,
    })
    await user.click(pickerTrigger)
    await user.click(screen.getByRole('button', { name: 'DEZ' }))

    expect(
      screen.getByText(/Selecione um mês de origem diferente/i)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /copiar orçamentos/i })
    ).toBeDisabled()
  })
})
