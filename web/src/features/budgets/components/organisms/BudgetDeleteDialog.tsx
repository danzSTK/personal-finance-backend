import { useEffect, useState } from 'react'
import { Info, Loader2 } from 'lucide-react'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog'
import { Button } from '@/shared/components/ui/button'
import { resolveApiError } from '@/shared/errors'
import { useDeleteBudget } from '../../api/mutations'
import type { BudgetDeleteState } from '../../types/budget-ui.types'
import {
  formatBudgetCategoryLabel,
  formatBudgetYearMonthLabel,
} from '../../utils/budget.utils'

export interface BudgetDeleteDialogProps {
  state: BudgetDeleteState
  onOpenChange: (open: boolean) => void
}

/** Confirmation AlertDialog for deleting a monthly budget without affecting transactions. */
export function BudgetDeleteDialog({
  state,
  onOpenChange,
}: BudgetDeleteDialogProps) {
  const deleteMutation = useDeleteBudget()
  const { reset: resetDeleteMutation } = deleteMutation
  const [lastState, setLastState] = useState<BudgetDeleteState>(state)

  if (state !== null && state !== lastState) {
    setLastState(state)
  }

  const isOpen = state !== null
  const activeState = state ?? lastState
  const item = activeState?.item ?? null

  useEffect(() => {
    if (!isOpen) {
      resetDeleteMutation()
    }
  }, [isOpen, resetDeleteMutation])

  const errorPresentation = deleteMutation.error
    ? resolveApiError(deleteMutation.error, 'budgets.delete')
    : null

  const categoryLabel = item
    ? formatBudgetCategoryLabel(item.category, false)
    : ''
  const monthLabel = item ? formatBudgetYearMonthLabel(item.yearMonth) : ''
  const linkedSubcategoriesCount = item?.subcategories.length ?? 0
  const unallocatedCents = item?.subcategoriesUnallocatedCents ?? 0

  const handleConfirm = () => {
    if (!isOpen || !item || deleteMutation.isPending) {
      return
    }

    deleteMutation.mutate(item.id, {
      onSuccess: () => {
        onOpenChange(false)
      },
    })
  }

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!deleteMutation.isPending) {
          onOpenChange(nextOpen)
        }
      }}
    >
      <AlertDialogContent className="border-border bg-card text-foreground">
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir orçamento?</AlertDialogTitle>
          <AlertDialogDescription>
            Excluir este orçamento remove apenas o limite de{' '}
            <strong className="font-medium text-foreground">
              {categoryLabel}
            </strong>{' '}
            em{' '}
            <strong className="font-medium text-foreground">{monthLabel}</strong>
            . Seus lançamentos não serão alterados.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {linkedSubcategoriesCount > 0 ? (
          <div
            role="status"
            data-slot="parent-budget-subcategories-notice"
            className="flex items-start gap-2.5 rounded-xl border border-state-info/30 bg-state-info/10 p-3 text-xs leading-5 text-foreground"
          >
            <Info
              className="mt-0.5 size-4 shrink-0 text-state-info"
              aria-hidden="true"
            />
            <p>
              Esta categoria possui{' '}
              <strong className="font-medium">
                {linkedSubcategoriesCount === 1
                  ? '1 sub-limite ativo'
                  : `${linkedSubcategoriesCount} sub-limites ativos`}
              </strong>{' '}
              neste mês, que continuarão ativos de forma independente.
              {unallocatedCents > 0 ? (
                <>
                  {' '}
                  O valor não alocado de{' '}
                  <strong className="numeric font-medium">
                    <MoneyValue cents={unallocatedCents} scope="detail" />
                  </strong>{' '}
                  voltará ao Saldo Livre.
                </>
              ) : null}
            </p>
          </div>
        ) : null}

        {errorPresentation ? <ApiErrorAlert error={errorPresentation} /> : null}

        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel
            className="h-11 rounded-xl border-border bg-secondary px-4 text-foreground hover:bg-accent hover:text-foreground"
            disabled={deleteMutation.isPending}
          >
            Cancelar
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            className="h-11 rounded-xl px-5"
            disabled={deleteMutation.isPending}
            onClick={handleConfirm}
          >
            {deleteMutation.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Excluindo...</span>
              </>
            ) : (
              'Excluir orçamento'
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
