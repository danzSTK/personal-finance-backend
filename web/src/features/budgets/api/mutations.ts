import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { toast } from '@/shared/hooks/use-toast'
import {
  BUDGET_API_ENDPOINTS,
  BUDGET_QUERY_KEYS,
} from '../constants/budget.constants'
import type {
  BudgetCopyResultResponse,
  BudgetItemResponse,
  CopyBudgetsDto,
  CreateBudgetDto,
  UpdateBudgetDto,
} from '../types/budget.types'

const useInvalidateBudgets = () => {
  const queryClient = useQueryClient()

  return () =>
    queryClient.invalidateQueries({
      queryKey: BUDGET_QUERY_KEYS.budgets,
      exact: false,
    })
}

export const useCreateBudget = () => {
  const invalidateBudgets = useInvalidateBudgets()

  return useMutation({
    mutationFn: async (dto: CreateBudgetDto) => {
      const { data } = await api.post<BudgetItemResponse>(
        BUDGET_API_ENDPOINTS.budgets,
        dto
      )

      return data
    },
    onSuccess: () => {
      void invalidateBudgets()
      toast({
        title: 'Orçamento criado',
        description: 'O limite mensal foi salvo com sucesso.',
      })
    },
  })
}

export const useUpdateBudget = () => {
  const invalidateBudgets = useInvalidateBudgets()

  return useMutation({
    mutationFn: async ({
      budgetId,
      dto,
    }: {
      budgetId: string
      dto: UpdateBudgetDto
    }) => {
      const { data } = await api.patch<BudgetItemResponse>(
        BUDGET_API_ENDPOINTS.byId(budgetId),
        dto
      )

      return data
    },
    onSuccess: () => {
      void invalidateBudgets()
      toast({
        title: 'Orçamento atualizado',
        description: 'O novo limite mensal foi salvo.',
      })
    },
  })
}

export const useDeleteBudget = () => {
  const invalidateBudgets = useInvalidateBudgets()

  return useMutation({
    mutationFn: async (budgetId: string) => {
      await api.delete(BUDGET_API_ENDPOINTS.byId(budgetId))
    },
    onSuccess: () => {
      void invalidateBudgets()
      toast({
        title: 'Orçamento excluído',
        description: 'As transações da categoria continuam preservadas.',
      })
    },
  })
}

export const useCopyBudgets = () => {
  const invalidateBudgets = useInvalidateBudgets()

  return useMutation({
    mutationFn: async (dto: CopyBudgetsDto) => {
      const { data } = await api.post<BudgetCopyResultResponse>(
        BUDGET_API_ENDPOINTS.copy,
        dto
      )

      return data
    },
    onSuccess: (result) => {
      void invalidateBudgets()
      if (result.copiedCount > 0) {
        toast({
          title: 'Orçamentos copiados',
          description:
            result.copiedCount === 1
              ? '1 orçamento foi copiado para a competência.'
              : `${result.copiedCount} orçamentos foram copiados para a competência.`,
        })
      }
    },
  })
}
