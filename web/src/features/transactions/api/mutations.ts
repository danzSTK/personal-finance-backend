import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { ACCOUNT_QUERY_KEYS } from '@/features/accounts/constants/account.constants'
import { FISCAL_NOTES_QUERY_KEYS } from '@/features/fiscal-notes'
import { showApiErrorToast } from '@/shared/errors'
import { toast } from '@/shared/hooks/use-toast'
import {
  TRANSACTION_API_ENDPOINTS,
  TRANSACTION_EXTERNAL_QUERY_KEY_PREFIXES,
  TRANSACTION_QUERY_KEYS,
} from '../constants/transaction.constants'
import type {
  ConfirmTransactionDto,
  CreateBalanceAdjustmentDto,
  CreateTransactionDto,
  Transaction,
  UpdateTransactionDto,
} from '../types/transaction.types'
import { getTransactionTypeLabel } from '../utils/transaction.utils'

const transactionPath = (transactionId: string) =>
  `${TRANSACTION_API_ENDPOINTS.transactions}/${transactionId}`

const useInvalidateTransactionData = () => {
  const queryClient = useQueryClient()

  return () => {
    void queryClient.invalidateQueries({
      queryKey: TRANSACTION_QUERY_KEYS.transactions,
      exact: false,
    })
    void queryClient.invalidateQueries({
      queryKey: ACCOUNT_QUERY_KEYS.accounts,
      exact: false,
    })
    void queryClient.invalidateQueries({
      queryKey: TRANSACTION_EXTERNAL_QUERY_KEY_PREFIXES.budgets,
      exact: false,
    })
  }
}

export const useCreateTransaction = () => {
  const invalidateTransactionData = useInvalidateTransactionData()

  return useMutation({
    mutationFn: async (dto: CreateTransactionDto) => {
      const { data } = await api.post<Transaction>(
        TRANSACTION_API_ENDPOINTS.transactions,
        dto
      )
      return data
    },
    onSuccess: (transaction) => {
      invalidateTransactionData()

      if (transaction.type === 'ADJUSTMENT') {
        toast({
          title: 'Ajuste registrado',
          description: 'O lançamento de ajuste foi salvo com sucesso.',
        })
        return
      }

      toast({
        title:
          transaction.type === 'TRANSFER'
            ? 'Transferência registrada'
            : 'Transação criada',
        description:
          transaction.type === 'TRANSFER'
            ? 'A movimentação entre suas contas foi salva.'
            : `${getTransactionTypeLabel(transaction.type)} registrada com sucesso.`,
      })
    },
  })
}

export const useCreateBalanceAdjustment = () => {
  const invalidateTransactionData = useInvalidateTransactionData()

  return useMutation({
    mutationFn: async (dto: CreateBalanceAdjustmentDto) => {
      const { data } = await api.post<Transaction>(
        TRANSACTION_API_ENDPOINTS.balanceAdjustments,
        dto
      )
      return data
    },
    onSuccess: () => {
      invalidateTransactionData()
      toast({
        title: 'Saldo reajustado',
        description:
          'O ajuste foi registrado e o saldo da conta foi atualizado.',
      })
    },
  })
}

export const useUpdateTransaction = () => {
  const invalidateTransactionData = useInvalidateTransactionData()

  return useMutation({
    mutationFn: async ({
      transactionId,
      dto,
    }: {
      transactionId: string
      dto: UpdateTransactionDto
    }) => {
      const { data } = await api.patch<Transaction>(
        transactionPath(transactionId),
        dto
      )
      return data
    },
    onSuccess: () => {
      invalidateTransactionData()
      toast({
        title: 'Transação atualizada',
        description: 'As alterações foram salvas.',
      })
    },
  })
}

export const useConfirmTransaction = () => {
  const invalidateTransactionData = useInvalidateTransactionData()

  return useMutation({
    mutationFn: async ({
      transactionId,
      dto,
    }: {
      transactionId: string
      dto: ConfirmTransactionDto
    }) => {
      const { data } = await api.patch<Transaction>(
        `${transactionPath(transactionId)}/confirm`,
        dto
      )
      return data
    },
    onSuccess: () => {
      invalidateTransactionData()
      toast({
        title: 'Transação efetivada',
        description: 'O lançamento agora entra no saldo atual.',
      })
    },
  })
}

export const useDeleteTransaction = () => {
  const queryClient = useQueryClient()
  const invalidateTransactionData = useInvalidateTransactionData()

  return useMutation({
    mutationFn: async (transactionId: string) => {
      await api.delete(transactionPath(transactionId))
    },
    onSuccess: (_data, deletedTransactionId) => {
      queryClient.removeQueries({
        queryKey: FISCAL_NOTES_QUERY_KEYS.byTransaction(deletedTransactionId),
      })
      void queryClient.invalidateQueries({
        queryKey: FISCAL_NOTES_QUERY_KEYS.lists(),
        exact: false,
      })
      void queryClient.invalidateQueries({
        queryKey: FISCAL_NOTES_QUERY_KEYS.details(),
        exact: false,
      })
      invalidateTransactionData()
      toast({
        title: 'Transação excluída',
        description: 'O lançamento foi excluído permanentemente.',
      })
    },
    onError: (error) => showApiErrorToast(error, 'transactions.delete'),
  })
}
