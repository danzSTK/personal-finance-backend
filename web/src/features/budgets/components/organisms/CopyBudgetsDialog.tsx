import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Copy, Info, Loader2 } from 'lucide-react'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { MonthYearPicker } from '@/shared/components/molecules/MonthYearPicker'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/shared/components/ui/sheet'
import { resolveApiError } from '@/shared/errors'
import { useIsMobile } from '@/shared/hooks/use-mobile'
import { cn } from '@/shared/lib/utils'
import { getCurrentYearMonth } from '@/shared/utils/dateOnly'
import { useCopyBudgets } from '../../api/mutations'
import { BUDGET_COPY_SKIP_REASON_LABELS } from '../../constants/budget.constants'
import type { BudgetCopyResultResponse } from '../../types/budget.types'
import {
  formatBudgetYearMonthLabel,
  parseYearMonthString,
  shiftYearMonthString,
  yearMonthToString,
} from '../../utils/budget.utils'

export interface CopyBudgetsDialogProps {
  open: boolean
  targetYearMonth: string
  onOpenChange: (open: boolean) => void
}

/** Dialog (desktop) / Bottom Sheet (mobile) for idempotently copying monthly budgets from a source month. */
export function CopyBudgetsDialog({
  open,
  targetYearMonth,
  onOpenChange,
}: CopyBudgetsDialogProps) {
  const isMobile = useIsMobile()
  const copyMutation = useCopyBudgets()
  const { reset: resetCopyMutation } = copyMutation

  const [sourceYearMonth, setSourceYearMonth] = useState<string>(() =>
    shiftYearMonthString(targetYearMonth, -1)
  )
  const [result, setResult] = useState<BudgetCopyResultResponse | null>(null)

  useEffect(() => {
    if (open) {
      setSourceYearMonth(shiftYearMonthString(targetYearMonth, -1))
      setResult(null)
      resetCopyMutation()
    } else {
      resetCopyMutation()
    }
  }, [open, resetCopyMutation, targetYearMonth])

  const isSameMonth = sourceYearMonth === targetYearMonth
  const sourceYearMonthValue =
    parseYearMonthString(sourceYearMonth) ?? getCurrentYearMonth()
  const targetLabel = formatBudgetYearMonthLabel(targetYearMonth)

  const errorPresentation = copyMutation.error
    ? resolveApiError(copyMutation.error, 'budgets.copy')
    : null

  const handleCopy = () => {
    if (isSameMonth || copyMutation.isPending) {
      return
    }

    copyMutation.mutate(
      {
        sourceYearMonth,
        targetYearMonth,
      },
      {
        onSuccess: (response) => {
          setResult(response)
        },
      }
    )
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!copyMutation.isPending) {
      onOpenChange(nextOpen)
    }
  }

  const Header = isMobile ? SheetHeader : DialogHeader
  const Title = isMobile ? SheetTitle : DialogTitle
  const Description = isMobile ? SheetDescription : DialogDescription
  const Footer = isMobile ? SheetFooter : DialogFooter

  const body = result ? (
    <>
      <Header className={isMobile ? 'p-0 pr-8 text-left' : undefined}>
        <Title className="flex items-center gap-2">
          <CheckCircle2
            className="size-5 text-state-income"
            aria-hidden="true"
          />
          <span>Resultado da cópia</span>
        </Title>
        <Description>
          De {formatBudgetYearMonthLabel(result.sourceYearMonth)} para{' '}
          {formatBudgetYearMonthLabel(result.targetYearMonth)}.
        </Description>
      </Header>

      <div className={cn('space-y-4', isMobile && 'mt-4')}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-[11px] text-muted-foreground">Copiados</p>
            <p
              className={cn(
                'numeric mt-1 text-lg font-semibold',
                result.copiedCount > 0
                  ? 'text-state-income'
                  : 'text-foreground'
              )}
            >
              {result.copiedCount}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-[11px] text-muted-foreground">Já existentes</p>
            <p className="numeric mt-1 text-lg font-semibold text-foreground">
              {result.skippedExistingCount}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-[11px] text-muted-foreground">Arquivadas</p>
            <p className="numeric mt-1 text-lg font-semibold text-foreground">
              {result.skippedArchivedCount}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-[11px] text-muted-foreground">Conflitos</p>
            <p
              className={cn(
                'numeric mt-1 text-lg font-semibold',
                result.skippedConflictCount > 0
                  ? 'text-state-warning'
                  : 'text-foreground'
              )}
            >
              {result.skippedConflictCount}
            </p>
          </div>
        </div>

        {result.copiedCount === 0 && result.skippedCount === 0 ? (
          <div className="rounded-xl border border-border bg-secondary/30 p-4 text-sm text-muted-foreground">
            Nenhum orçamento encontrado no mês de origem para copiar.
          </div>
        ) : null}

        {result.skipped.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Itens não copiados ({result.skipped.length})
            </p>
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {result.skipped.map((skippedItem) => (
                <li
                  key={`${skippedItem.categoryId}-${skippedItem.reason}`}
                  className="rounded-xl border border-border bg-secondary/40 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {skippedItem.categoryDisplayName}
                    </span>
                    <span className="numeric text-xs font-medium text-muted-foreground">
                      <MoneyValue cents={skippedItem.limitCents} scope="detail" />
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[11px]',
                        skippedItem.reason === 'PARENT_LIMIT_EXCEEDED' ||
                          skippedItem.reason ===
                            'LIMIT_BELOW_SUBCATEGORIES_SUM'
                          ? 'border-state-warning/30 bg-state-warning/15 text-state-warning'
                          : 'border-border bg-card text-muted-foreground'
                      )}
                    >
                      {BUDGET_COPY_SKIP_REASON_LABELS[skippedItem.reason]}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {skippedItem.message}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <Footer className={cn('gap-2', isMobile && 'mt-5 px-0 pb-0')}>
        <Button
          type="button"
          className="h-11 rounded-xl px-5 font-semibold"
          onClick={() => onOpenChange(false)}
        >
          Concluir
        </Button>
      </Footer>
    </>
  ) : (
    <>
      <Header className={isMobile ? 'p-0 pr-8 text-left' : undefined}>
        <Title className="flex items-center gap-2">
          <Copy className="size-4 text-primary" aria-hidden="true" />
          <span>Copiar orçamentos</span>
        </Title>
        <Description>
          Traga os limites de outro mês para{' '}
          <strong className="font-medium text-foreground">{targetLabel}</strong>{' '}
          sem sobrescrever o que já existe.
        </Description>
      </Header>

      <div className={cn('space-y-4', isMobile && 'mt-4')}>
        {errorPresentation ? <ApiErrorAlert error={errorPresentation} /> : null}

        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="space-y-2">
            <Label>Mês de origem</Label>
            <MonthYearPicker
              value={sourceYearMonthValue}
              onChange={(next) => setSourceYearMonth(yearMonthToString(next))}
              ariaLabel={`Selecionar mês de origem, atual ${formatBudgetYearMonthLabel(sourceYearMonth)}`}
              triggerClassName="w-full"
            />
          </div>

          <div
            aria-hidden="true"
            className="hidden h-11 items-center justify-center text-muted-foreground sm:flex"
          >
            <ArrowRight className="size-4" />
          </div>

          <div className="space-y-2">
            <Label>Mês de destino</Label>
            <div className="flex h-11 items-center justify-center rounded-full border border-border bg-secondary/50 px-4 text-sm font-semibold text-foreground">
              {targetLabel}
            </div>
          </div>
        </div>

        {isSameMonth ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            Selecione um mês de origem diferente de {targetLabel}.
          </p>
        ) : null}

        <div className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground">
          <Info
            className="mt-0.5 size-4 shrink-0 text-state-info"
            aria-hidden="true"
          />
          <p>
            Categorias arquivadas e orçamentos já existentes em {targetLabel}{' '}
            são preservados automaticamente.
          </p>
        </div>
      </div>

      <Footer className={cn('gap-2', isMobile && 'mt-5 px-0 pb-0')}>
        <Button
          type="button"
          variant="outline"
          disabled={copyMutation.isPending}
          className="h-11 rounded-xl border-border bg-secondary px-5 text-foreground hover:bg-accent"
          onClick={() => onOpenChange(false)}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={isSameMonth || copyMutation.isPending}
          className="h-11 rounded-xl px-5 font-semibold"
          onClick={handleCopy}
        >
          {copyMutation.isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Copiando...</span>
            </>
          ) : (
            'Copiar orçamentos'
          )}
        </Button>
      </Footer>
    </>
  )

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[90dvh] overflow-y-auto rounded-t-3xl border-border bg-card px-5 pt-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-foreground"
        >
          {body}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        closeDisabled={copyMutation.isPending}
        className="sm:max-w-lg"
      >
        {body}
      </DialogContent>
    </Dialog>
  )
}
