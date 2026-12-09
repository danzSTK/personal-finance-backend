import { useMemo, useState } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import {
  API_ERROR_CODES,
  isApiErrorCode,
  resolveApiError,
} from '@/shared/errors'
import {
  useDeleteCategory,
  useDeleteCategoryWithMerge,
} from '../../api/mutations'
import { useCategories } from '../../api/queries'
import { CATEGORY_DEFAULT_PAGE } from '../../constants/category.constants'
import type { ManageableCategoryType } from '../../types/category.types'
import type { CategoryDeleteState } from '../../types/category-ui.types'
import {
  buildCategoryLookup,
  canManageCategory,
  filterActiveCategoryTree,
  formatCategoryHierarchyLabel,
  getCategoryTypeLabel,
  isManagementType,
} from '../../utils/category.utils'
import { CategoryHierarchyCommand } from '../molecules/CategoryHierarchyCommand'

interface CategoryDeleteDialogsProps {
  state: CategoryDeleteState
  onStateChange: (state: CategoryDeleteState) => void
}

type ConfirmDeleteState = Extract<
  NonNullable<CategoryDeleteState>,
  { mode: 'confirm' }
>
type MergeDeleteState = Extract<
  NonNullable<CategoryDeleteState>,
  { mode: 'merge' }
>

export function CategoryDeleteDialogs({
  state,
  onStateChange,
}: CategoryDeleteDialogsProps) {
  const deleteCategoryMutation = useDeleteCategory()
  const deleteWithMergeMutation = useDeleteCategoryWithMerge()
  const [targetCategoryId, setTargetCategoryId] = useState<string | null>(null)
  const [lastConfirmState, setLastConfirmState] =
    useState<ConfirmDeleteState | null>(
      state?.mode === 'confirm' ? state : null
    )
  const [lastMergeState, setLastMergeState] = useState<MergeDeleteState | null>(
    state?.mode === 'merge' ? state : null
  )

  if (state?.mode === 'confirm' && state !== lastConfirmState) {
    setLastConfirmState(state)
  }
  if (state?.mode === 'merge' && state !== lastMergeState) {
    setLastMergeState(state)
  }

  const isConfirmOpen = state?.mode === 'confirm' && state.category !== null
  const isMergeOpen = state?.mode === 'merge' && state.category !== null

  const confirmState = state?.mode === 'confirm' ? state : lastConfirmState
  const mergeState = state?.mode === 'merge' ? state : lastMergeState

  const confirmCategory = confirmState?.category ?? null
  const mergeCategory = mergeState?.category ?? null
  const targetType: ManageableCategoryType =
    mergeCategory && isManagementType(mergeCategory.type)
      ? mergeCategory.type
      : 'EXPENSE'
  const hasKnownChildren = Boolean(confirmState?.hasKnownChildren)

  const deleteError = deleteCategoryMutation.error
    ? resolveApiError(deleteCategoryMutation.error, 'categories.delete')
    : null
  const mergeError = deleteWithMergeMutation.error
    ? resolveApiError(deleteWithMergeMutation.error, 'categories.merge-delete')
    : null

  const { data: targetCategoriesResponse, isLoading: isLoadingTargets } =
    useCategories(
      {
        page: CATEGORY_DEFAULT_PAGE,
        limit: 100,
        type: targetType,
        search: '',
        includeArchived: false,
      },
      { enabled: isMergeOpen }
    )

  const eligibleTargetTree = useMemo(() => {
    const activeTree = filterActiveCategoryTree(
      targetCategoriesResponse?.data ?? [],
      targetType
    )

    return activeTree
      .filter((root) => canManageCategory(root))
      .map((root) => ({
        ...root,
        children: root.children.filter((child) => canManageCategory(child)),
      }))
  }, [targetCategoriesResponse?.data, targetType])

  const visibleTargetCount = useMemo(() => {
    if (!mergeCategory) {
      return 0
    }

    return eligibleTargetTree
      .filter((root) => root.id !== mergeCategory.id)
      .reduce(
        (total, root) =>
          total +
          1 +
          root.children.filter((child) => child.id !== mergeCategory.id).length,
        0
      )
  }, [mergeCategory, eligibleTargetTree])

  const targetLookup = useMemo(
    () => buildCategoryLookup(eligibleTargetTree),
    [eligibleTargetTree]
  )

  const selectedTargetLabel = useMemo(() => {
    if (!targetCategoryId) {
      return null
    }

    const selected = targetLookup.byId.get(targetCategoryId)
    if (!selected) {
      return null
    }

    const parent = targetLookup.parentById.get(selected.id) ?? null
    return formatCategoryHierarchyLabel(selected, parent)
  }, [targetCategoryId, targetLookup])

  const hasLinkedBudgetsError = isApiErrorCode(
    deleteCategoryMutation.error,
    API_ERROR_CODES.categoryHasBudgets
  )

  const close = () => {
    setTargetCategoryId(null)
    deleteCategoryMutation.reset()
    deleteWithMergeMutation.reset()
    onStateChange(null)
  }

  const openMergeDialog = () => {
    if (!confirmCategory) {
      return
    }

    deleteCategoryMutation.reset()
    deleteWithMergeMutation.reset()
    setTargetCategoryId(null)
    onStateChange({ mode: 'merge', category: confirmCategory })
  }

  const handleDelete = () => {
    if (!isConfirmOpen || !confirmCategory || hasKnownChildren) {
      return
    }

    deleteCategoryMutation.mutate(confirmCategory.id, {
      onSuccess: close,
      onError: (error) => {
        if (isApiErrorCode(error, API_ERROR_CODES.categoryHasTransactions)) {
          openMergeDialog()
        }
      },
    })
  }

  const handleMergeDelete = () => {
    if (!isMergeOpen || !mergeCategory || !targetCategoryId) {
      return
    }

    deleteWithMergeMutation.mutate(
      {
        categoryId: mergeCategory.id,
        dto: { targetCategoryId },
      },
      { onSuccess: close }
    )
  }

  return (
    <>
      <AlertDialog
        open={isConfirmOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            close()
          }
        }}
      >
        <AlertDialogContent className="border-border bg-card text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir categoria?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {confirmCategory
                ? `${confirmCategory.displayName} será removida se não houver lançamentos, orçamentos ou subcategorias vinculados.`
                : 'A categoria será removida se não houver lançamentos, orçamentos ou subcategorias vinculados.'}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {hasKnownChildren ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-state-warning/40 bg-state-warning/10 p-3 text-sm text-foreground"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-state-warning"
                aria-hidden="true"
              />
              <p className="leading-5">
                Esta categoria possui subcategorias vinculadas. Mova ou exclua
                todas as subcategorias primeiro para poder excluir esta
                categoria principal.
              </p>
            </div>
          ) : null}

          {deleteError ? <ApiErrorAlert error={deleteError} /> : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="border-border bg-secondary text-foreground hover:bg-accent hover:text-foreground">
              Cancelar
            </AlertDialogCancel>
            {hasLinkedBudgetsError ? (
              <Button
                type="button"
                variant="secondary"
                className="border-primary/40 bg-primary/15 text-primary hover:bg-primary/25"
                onClick={openMergeDialog}
              >
                Mover para outra categoria
              </Button>
            ) : null}
            <Button
              type="button"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteCategoryMutation.isPending || hasKnownChildren}
              onClick={handleDelete}
            >
              {deleteCategoryMutation.isPending ? 'Excluindo...' : 'Excluir'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={isMergeOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            close()
          }
        }}
      >
        <DialogContent className="border-border bg-card text-foreground sm:max-w-xl">
          <DialogHeader className="pr-10">
            <DialogTitle>Mover lançamentos e orçamentos</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Escolha uma categoria ou subcategoria ativa de{' '}
              {getCategoryTypeLabel(targetType).toLowerCase()} para receber os
              lançamentos e os orçamentos sem conflito de{' '}
              {mergeCategory?.displayName} antes de excluir esta categoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {mergeError ? <ApiErrorAlert error={mergeError} /> : null}

            {isLoadingTargets ? (
              <div className="rounded-2xl border border-border bg-secondary p-4 text-sm text-muted-foreground">
                Carregando categorias disponíveis...
              </div>
            ) : null}

            {!isLoadingTargets && visibleTargetCount === 0 ? (
              <div className="rounded-2xl border border-border bg-secondary p-4 text-sm leading-6 text-muted-foreground">
                Nenhuma categoria ativa do mesmo tipo está disponível. Crie ou
                restaure uma categoria antes de excluir esta.
              </div>
            ) : null}

            {!isLoadingTargets && visibleTargetCount > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-border bg-secondary/30">
                <CategoryHierarchyCommand
                  categories={eligibleTargetTree}
                  selectedId={targetCategoryId}
                  onSelect={setTargetCategoryId}
                  excludeCategoryId={mergeCategory?.id}
                  highlightParentId={mergeCategory?.parentId ?? null}
                  searchPlaceholder="Buscar categoria ou subcategoria destino..."
                  emptyMessage="Nenhuma categoria destino encontrada."
                  className="bg-transparent"
                  listClassName="max-h-64"
                />
              </div>
            ) : null}

            {selectedTargetLabel ? (
              <p className="text-xs text-muted-foreground">
                Destino selecionado:{' '}
                <span className="font-medium text-foreground">
                  {selectedTargetLabel}
                </span>
              </p>
            ) : null}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-border bg-secondary text-foreground hover:bg-accent hover:text-foreground"
              onClick={close}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={
                !targetCategoryId ||
                deleteWithMergeMutation.isPending ||
                visibleTargetCount === 0
              }
              onClick={handleMergeDelete}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {deleteWithMergeMutation.isPending
                ? 'Movendo...'
                : 'Mover e excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
