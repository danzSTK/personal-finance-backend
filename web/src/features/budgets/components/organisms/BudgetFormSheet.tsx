import { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { AlertTriangle, Info, Loader2 } from 'lucide-react'
import {
  CategoryCombobox,
  CategoryVisualBadge,
  filterActiveCategoryTree,
  normalizeCategoryTree,
  useCategories,
  type Category,
  type CategoryTreeItem,
} from '@/features/categories'
import { CurrencyInput } from '@/shared/components/atoms/CurrencyInput'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/shared/components/ui/sheet'
import { applyApiFieldErrors, resolveApiError } from '@/shared/errors'
import { useIsMobile } from '@/shared/hooks/use-mobile'
import { cn } from '@/shared/lib/utils'
import { useCreateBudget, useUpdateBudget } from '../../api/mutations'
import {
  budgetEditSchema,
  budgetFormSchema,
  type BudgetFormValues,
} from '../../schemas/budget.schema'
import type { BudgetOverviewItem } from '../../types/budget.types'
import type { BudgetSheetState } from '../../types/budget-ui.types'
import {
  computeBudgetHierarchyGuidance,
  formatBudgetCategoryLabel,
  formatBudgetYearMonthLabel,
  getBudgetedCategoryIds,
  resolveBudgetCategoryVisual,
} from '../../utils/budget.utils'

export interface BudgetFormSheetProps {
  state: BudgetSheetState
  yearMonth: string
  overviewItems: readonly BudgetOverviewItem[]
  onOpenChange: (open: boolean) => void
}

const budgetEditFormSchema = budgetEditSchema.extend({
  categoryId: z.string(),
})

const isEligibleExpenseCategory = (category: Category): boolean =>
  category.type === 'EXPENSE' &&
  !category.isArchived &&
  !category.isSystem &&
  category.isEditable &&
  category.isVisibleInManagement

/** Sheet for creating or editing a monthly budget with live parent/children ceiling guidance. */
export function BudgetFormSheet({
  state,
  yearMonth,
  overviewItems,
  onOpenChange,
}: BudgetFormSheetProps) {
  const isMobile = useIsMobile()
  const createMutation = useCreateBudget()
  const updateMutation = useUpdateBudget()
  const { reset: resetCreate } = createMutation
  const { reset: resetUpdate } = updateMutation

  const [lastState, setLastState] = useState<BudgetSheetState>(state)
  if (state !== null && state !== lastState) {
    setLastState(state)
  }

  const isOpen = state !== null
  const activeState = state ?? lastState
  const isEditing = activeState?.mode === 'edit'
  const editingItem = activeState?.mode === 'edit' ? activeState.item : null
  const initialParentCategoryId =
    activeState?.mode === 'create'
      ? (activeState.initialParentCategoryId ?? null)
      : null
  const preselectedCategoryId =
    activeState?.mode === 'create'
      ? (activeState.preselectedCategoryId ?? null)
      : null

  const { data: categoriesResponse, isLoading: isLoadingCategories } =
    useCategories(
      {
        page: 1,
        limit: 100,
        type: 'EXPENSE',
        search: '',
        includeArchived: false,
      },
      { enabled: isOpen }
    )

  const rawCategories = useMemo(
    () => categoriesResponse?.data ?? [],
    [categoriesResponse?.data]
  )

  const activeExpenseTree = useMemo(() => {
    const activeTree = filterActiveCategoryTree(rawCategories)
    return normalizeCategoryTree(activeTree)
      .filter(isEligibleExpenseCategory)
      .map((root) => ({
        ...root,
        children: root.children.filter(isEligibleExpenseCategory),
      }))
  }, [rawCategories])

  const budgetedCategoryIds = useMemo(
    () => getBudgetedCategoryIds(overviewItems),
    [overviewItems]
  )

  const scopedParentCategory = useMemo(() => {
    if (!initialParentCategoryId) {
      return null
    }

    return (
      activeExpenseTree.find((root) => root.id === initialParentCategoryId) ??
      null
    )
  }, [activeExpenseTree, initialParentCategoryId])

  const selectableCategories = useMemo<CategoryTreeItem[]>(() => {
    if (initialParentCategoryId) {
      if (!scopedParentCategory) {
        return []
      }

      return scopedParentCategory.children
        .filter((child) => !budgetedCategoryIds.has(child.id))
        .map((child) => ({
          ...child,
          parentId: null,
          colorToken: child.colorToken ?? scopedParentCategory.colorToken,
          iconKey: child.iconKey ?? scopedParentCategory.iconKey,
          children: [],
        }))
    }

    const result: CategoryTreeItem[] = []

    for (const root of activeExpenseTree) {
      const availableChildren = root.children.filter(
        (child) => !budgetedCategoryIds.has(child.id)
      )

      if (!budgetedCategoryIds.has(root.id)) {
        result.push({
          ...root,
          children: availableChildren,
        })
        continue
      }

      for (const child of availableChildren) {
        result.push({
          ...child,
          parentId: null,
          displayName: `${root.displayName} › ${child.displayName}`,
          colorToken: child.colorToken ?? root.colorToken,
          iconKey: child.iconKey ?? root.iconKey,
          children: [],
        })
      }
    }

    return result
  }, [
    activeExpenseTree,
    budgetedCategoryIds,
    initialParentCategoryId,
    scopedParentCategory,
  ])

  const activeSchema = isEditing ? budgetEditFormSchema : budgetFormSchema

  const form = useForm<BudgetFormValues>({
    resolver: zodResolver(activeSchema),
    defaultValues: {
      categoryId: '',
    },
  })

  const { reset: resetForm, setError, setFocus, control, watch, handleSubmit } =
    form

  useEffect(() => {
    if (!isOpen) {
      resetCreate()
      resetUpdate()
      return
    }

    resetCreate()
    resetUpdate()

    if (editingItem) {
      resetForm({
        categoryId: editingItem.categoryId,
        limitCents: editingItem.limitCents,
      })
      return
    }

    resetForm({
      categoryId: preselectedCategoryId ?? '',
      limitCents: undefined,
    })
  }, [
    editingItem,
    isOpen,
    preselectedCategoryId,
    resetCreate,
    resetForm,
    resetUpdate,
  ])

  const watchedCategoryId = watch('categoryId')
  const watchedLimitCents = watch('limitCents')

  const effectiveCategoryId = editingItem
    ? editingItem.categoryId
    : watchedCategoryId

  const hierarchyGuidance = useMemo(
    () =>
      computeBudgetHierarchyGuidance({
        categoryId: effectiveCategoryId,
        categories: rawCategories,
        overviewItems,
        editingBudgetId: editingItem?.id ?? null,
      }),
    [effectiveCategoryId, editingItem?.id, overviewItems, rawCategories]
  )

  const isOverParentCeiling =
    hierarchyGuidance.parentBudget !== undefined &&
    typeof watchedLimitCents === 'number' &&
    watchedLimitCents > hierarchyGuidance.parentBudget.availableCents

  const isBelowChildrenSum =
    hierarchyGuidance.childrenSumCents > 0 &&
    typeof watchedLimitCents === 'number' &&
    watchedLimitCents > 0 &&
    watchedLimitCents < hierarchyGuidance.childrenSumCents

  const isPending = createMutation.isPending || updateMutation.isPending
  const activeError = isEditing ? updateMutation.error : createMutation.error
  const errorPresentation = activeError
    ? resolveApiError(activeError, isEditing ? 'budgets.update' : 'budgets.create')
    : null

  const targetMonthLabel = formatBudgetYearMonthLabel(
    editingItem ? editingItem.yearMonth : yearMonth
  )

  const hasNoSelectableCategories =
    !isEditing && !isLoadingCategories && selectableCategories.length === 0

  const onSubmit = handleSubmit((values) => {
    if (!isOpen || isPending || typeof values.limitCents !== 'number') {
      return
    }

    if (editingItem) {
      updateMutation.mutate(
        {
          budgetId: editingItem.id,
          dto: { limitCents: values.limitCents },
        },
        {
          onSuccess: () => {
            onOpenChange(false)
          },
          onError: (error) => {
            const resolved = resolveApiError(error, 'budgets.update')
            applyApiFieldErrors({
              fieldErrors: resolved.fieldErrors,
              fieldMap: { limitCents: 'limitCents' },
              setError,
              setFocus,
            })
          },
        }
      )
      return
    }

    createMutation.mutate(
      {
        categoryId: values.categoryId,
        yearMonth,
        limitCents: values.limitCents,
      },
      {
        onSuccess: () => {
          onOpenChange(false)
        },
        onError: (error) => {
          const resolved = resolveApiError(error, 'budgets.create')
          applyApiFieldErrors({
            fieldErrors: resolved.fieldErrors,
            fieldMap: {
              categoryId: 'categoryId',
              limitCents: 'limitCents',
            },
            setError,
            setFocus,
          })
        },
      }
    )
  })

  const editingCategoryVisual = editingItem
    ? resolveBudgetCategoryVisual(editingItem.category)
    : null
  const editingCategoryLabel = editingItem
    ? formatBudgetCategoryLabel(editingItem.category, false)
    : ''

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!isPending) {
          onOpenChange(nextOpen)
        }
      }}
    >
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className="flex max-h-[90dvh] w-full flex-col gap-0 rounded-t-3xl border-border bg-card p-0 text-foreground md:h-full md:max-h-none md:rounded-none md:sm:max-w-md"
      >
        <SheetHeader className="border-b border-border pr-12">
          <SheetTitle>
            {isEditing
              ? 'Editar limite do orçamento'
              : initialParentCategoryId
                ? 'Adicionar sub-limite'
                : 'Novo orçamento'}
          </SheetTitle>
          <SheetDescription>
            Competência: {targetMonthLabel}. Defina o teto mensal para manter
            seus gastos no ritmo.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={onSubmit}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            {errorPresentation ? (
              <ApiErrorAlert error={errorPresentation} />
            ) : null}

            {isEditing && editingItem && editingCategoryVisual ? (
              <div className="space-y-2">
                <Label>Categoria</Label>
                <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5">
                  <CategoryVisualBadge
                    category={{
                      colorToken: editingCategoryVisual.colorOption.key,
                      iconKey: editingCategoryVisual.iconOption.key,
                      type: 'EXPENSE',
                    }}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {editingCategoryLabel}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Categoria e competência não podem ser alteradas após a
                      criação.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {scopedParentCategory ? (
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                    <CategoryVisualBadge
                      category={scopedParentCategory}
                      size="sm"
                    />
                    <span>
                      Sub-limite em{' '}
                      <strong className="font-medium text-foreground">
                        {scopedParentCategory.displayName}
                      </strong>
                    </span>
                  </div>
                ) : null}

                <Label htmlFor="budget-category-combobox">
                  {initialParentCategoryId ? 'Subcategoria' : 'Categoria'}
                </Label>

                {hasNoSelectableCategories ? (
                  <div className="rounded-xl border border-border bg-secondary/40 p-3.5 text-sm text-muted-foreground">
                    {initialParentCategoryId
                      ? 'Todas as subcategorias ativas desta categoria principal já possuem orçamento neste mês.'
                      : 'Todas as categorias de despesa ativas já possuem orçamento neste mês.'}
                  </div>
                ) : (
                  <Controller
                    control={control}
                    name="categoryId"
                    render={({ field }) => (
                      <CategoryCombobox
                        id="budget-category-combobox"
                        categories={selectableCategories}
                        value={field.value || null}
                        onValueChange={(nextId) => {
                          field.onChange(nextId ?? '')
                        }}
                        placeholder={
                          initialParentCategoryId
                            ? 'Escolha uma subcategoria'
                            : 'Escolha uma categoria de despesa'
                        }
                        ariaLabel="Categoria do orçamento"
                        invalid={Boolean(form.formState.errors.categoryId)}
                        isLoading={isLoadingCategories}
                        disabled={isPending}
                      />
                    )}
                  />
                )}

                {form.formState.errors.categoryId ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.categoryId.message}
                  </p>
                ) : null}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="budget-limit-input">Limite mensal</Label>
              <Controller
                control={control}
                name="limitCents"
                render={({ field }) => (
                  <CurrencyInput
                    id="budget-limit-input"
                    ref={field.ref}
                    valueCents={field.value}
                    onValueCentsChange={(nextCents) => {
                      // O Controller trata `undefined` como "sem valor" e volta
                      // ao default (o limite salvo); `null` mantém o campo vazio
                      // e o schema rejeita com a mensagem de limite obrigatório.
                      field.onChange(nextCents ?? null)
                    }}
                    onBlur={field.onBlur}
                    disabled={isPending || hasNoSelectableCategories}
                    aria-label="Limite mensal"
                    aria-invalid={Boolean(form.formState.errors.limitCents)}
                    className="h-11 rounded-xl border-border bg-secondary text-foreground"
                  />
                )}
              />
              {form.formState.errors.limitCents ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.limitCents.message}
                </p>
              ) : null}
            </div>

            {hierarchyGuidance.parentBudget ? (
              <div
                role="status"
                data-slot="parent-ceiling-guidance"
                className={cn(
                  'rounded-xl border p-3.5 text-xs',
                  isOverParentCeiling
                    ? 'border-state-warning/40 bg-state-warning/15 text-foreground'
                    : 'border-state-info/30 bg-state-info/10 text-foreground'
                )}
              >
                <div className="flex items-start gap-2.5">
                  {isOverParentCeiling ? (
                    <AlertTriangle
                      className="mt-0.5 size-4 shrink-0 text-state-warning"
                      aria-hidden="true"
                    />
                  ) : (
                    <Info
                      className="mt-0.5 size-4 shrink-0 text-state-info"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="font-medium">
                      Disponível no teto de{' '}
                      {hierarchyGuidance.parentBudget.displayName}:{' '}
                      <MoneyValue
                        cents={hierarchyGuidance.parentBudget.availableCents}
                        scope="detail"
                      />
                    </p>
                    <p className="text-muted-foreground">
                      Teto da categoria principal:{' '}
                      <MoneyValue
                        cents={hierarchyGuidance.parentBudget.limitCents}
                        scope="detail"
                      />
                      .
                      {isOverParentCeiling
                        ? ' O valor digitado ultrapassa o teto disponível e será rejeitado ao salvar.'
                        : ''}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            {hierarchyGuidance.childrenSumCents > 0 ? (
              <div
                role="status"
                data-slot="children-sum-guidance"
                className={cn(
                  'rounded-xl border p-3.5 text-xs',
                  isBelowChildrenSum
                    ? 'border-state-warning/40 bg-state-warning/15 text-foreground'
                    : 'border-state-info/30 bg-state-info/10 text-foreground'
                )}
              >
                <div className="flex items-start gap-2.5">
                  {isBelowChildrenSum ? (
                    <AlertTriangle
                      className="mt-0.5 size-4 shrink-0 text-state-warning"
                      aria-hidden="true"
                    />
                  ) : (
                    <Info
                      className="mt-0.5 size-4 shrink-0 text-state-info"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="font-medium">
                      Soma das subcategorias neste mês:{' '}
                      <MoneyValue
                        cents={hierarchyGuidance.childrenSumCents}
                        scope="detail"
                      />
                    </p>
                    <p className="text-muted-foreground">
                      {isBelowChildrenSum
                        ? 'O limite informado está abaixo da soma das subcategorias orçadas.'
                        : 'O teto da categoria principal precisa cobrir a soma das subcategorias.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <SheetFooter className="gap-2 border-t border-border pb-[max(env(safe-area-inset-bottom),1rem)] sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl border-border bg-secondary px-4 text-foreground hover:bg-accent hover:text-foreground"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="h-11 rounded-xl px-5"
              disabled={isPending || hasNoSelectableCategories}
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Salvando...</span>
                </>
              ) : isEditing ? (
                'Salvar alteração'
              ) : (
                'Criar orçamento'
              )}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
