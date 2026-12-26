import { useEffect, useMemo, useRef } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Check, Ellipsis } from 'lucide-react'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { Input } from '@/shared/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/shared/components/ui/sheet'
import { Textarea } from '@/shared/components/ui/textarea'
import { applyApiFieldErrors, resolveApiError } from '@/shared/errors'
import { cn } from '@/shared/lib/utils'
import { useCreateCategory, useUpdateCategory } from '../../api/mutations'
import { useCategories, useCategoryMetadata } from '../../api/queries'
import {
  CATEGORY_DEFAULT_PAGE,
  mergeCategoryColorMetadata,
  mergeCategoryIconMetadata,
} from '../../constants/category.constants'
import {
  type CategoryFormValues,
  categoryFormSchema,
} from '../../schemas/category.schema'
import type {
  Category,
  CategoryManagementType,
  CreateCategoryDto,
  ManageableCategoryType,
  UpdateCategoryDto,
} from '../../types/category.types'
import type { CategorySheetState } from '../../types/category-ui.types'
import {
  canCreateSubcategory,
  getCategoryColorOption,
  getCategoryColorToken,
  getCategoryIconKey,
  getCategoryIconOption,
  getDefaultCategoryColor,
  getDefaultCategoryIcon,
  isManagementType,
  isRootCategory,
  isSubcategory,
  normalizeCategoryTree,
  resolveCategoryColorOption,
  resolveCategoryIconOption,
} from '../../utils/category.utils'
import { CategoryCombobox } from '../molecules/CategoryCombobox'
import { CategoryFormField } from '../molecules/CategoryFormField'

interface CategoryFormSheetProps {
  state: CategorySheetState
  onOpenChange: (isOpen: boolean) => void
  onCreated?: (category: Category) => void
}

const inputClassName =
  'h-11 rounded-xl border-border bg-secondary text-foreground placeholder:text-muted-foreground focus-visible:ring-ring focus-visible:ring-offset-secondary'

const VISIBLE_METADATA_OPTIONS = 5

const NO_USER_CHOICES = { color: false, icon: false, includeInReports: false }

export function CategoryFormSheet({
  state,
  onOpenChange,
  onCreated,
}: CategoryFormSheetProps) {
  const createCategoryMutation = useCreateCategory()
  const updateCategoryMutation = useUpdateCategory()
  const { data: categoryMetadata } = useCategoryMetadata()
  const isOpen = state !== null
  const isEditing = state?.mode === 'edit'
  const targetType: ManageableCategoryType =
    state?.mode === 'edit'
      ? isManagementType(state.category.type)
        ? state.category.type
        : 'EXPENSE'
      : (state?.type ?? 'EXPENSE')
  const managementType: CategoryManagementType =
    targetType === 'INCOME' ? 'INCOME' : 'EXPENSE'

  const { data: parentCategoriesResponse, isLoading: isLoadingParents } =
    useCategories(
      {
        page: CATEGORY_DEFAULT_PAGE,
        limit: 100,
        type: targetType,
        search: '',
        includeArchived: false,
      },
      { enabled: isOpen }
    )

  const eligibleParentCategories = useMemo(() => {
    const roots = normalizeCategoryTree(
      parentCategoriesResponse?.data ?? []
    ).filter((root) => canCreateSubcategory(root) && root.type === targetType)

    const knownParent =
      state?.mode === 'create'
        ? state.initialParent
        : state?.mode === 'edit'
          ? state.parent
          : null

    if (
      knownParent &&
      knownParent.type === targetType &&
      canCreateSubcategory(knownParent) &&
      !roots.some((root) => root.id === knownParent.id)
    ) {
      return [knownParent, ...roots]
    }

    return roots
  }, [parentCategoriesResponse?.data, state, targetType])

  const isPending =
    createCategoryMutation.isPending || updateCategoryMutation.isPending
  const mutationError = isEditing
    ? updateCategoryMutation.error
    : createCategoryMutation.error
  const errorPresentation = useMemo(
    () =>
      mutationError
        ? resolveApiError(
            mutationError,
            isEditing ? 'categories.update' : 'categories.create'
          )
        : null,
    [isEditing, mutationError]
  )

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: getCategoryFormDefaults(state),
  })
  // Só o que o usuário escolheu resiste à troca de categoria pai. `dirtyFields` não serve:
  // também marca valores herdados, por comparar com os valores padrão.
  const userChoices = useRef(NO_USER_CHOICES)
  const resetCategoryForm = form.reset
  const resetCreateCategory = createCategoryMutation.reset
  const resetUpdateCategory = updateCategoryMutation.reset

  useEffect(() => {
    if (!state) {
      return
    }

    resetCreateCategory()
    resetUpdateCategory()
    resetCategoryForm(getCategoryFormDefaults(state))
    userChoices.current = NO_USER_CHOICES
  }, [resetCategoryForm, resetCreateCategory, resetUpdateCategory, state])

  useEffect(() => {
    if (!errorPresentation) return

    applyApiFieldErrors<CategoryFormValues>({
      fieldErrors: errorPresentation.fieldErrors,
      fieldMap: {
        parentId: 'parentId',
        displayName: 'displayName',
        description: 'description',
        color: 'color',
        colorToken: 'color',
        icon: 'icon',
        iconKey: 'icon',
        includeInReports: 'includeInReports',
        sortOrder: 'sortOrder',
      },
      setError: form.setError,
      setFocus: form.setFocus,
    })
  }, [errorPresentation, form.setError, form.setFocus])

  const selectedParentId = form.watch('parentId')
  const selectedColor = form.watch('color')
  const selectedIcon = form.watch('icon')

  const selectedParent = useMemo(() => {
    if (!selectedParentId) {
      return null
    }

    const fromList = eligibleParentCategories.find(
      (item) => item.id === selectedParentId
    )
    if (fromList) {
      return fromList
    }

    if (
      state?.mode === 'create' &&
      state.initialParent?.id === selectedParentId
    ) {
      return state.initialParent
    }

    if (state?.mode === 'edit' && state.parent?.id === selectedParentId) {
      return state.parent
    }

    return null
  }, [eligibleParentCategories, selectedParentId, state])

  const isSubcategoryMode = selectedParentId !== null
  const isParentSelectionLocked =
    isEditing &&
    Boolean(state.hasKnownChildren) &&
    isRootCategory(state.category)

  const inheritedColorOption = resolveCategoryColorOption(
    selectedParent ?? { colorToken: null, type: managementType },
    null,
    managementType
  )
  const inheritedIconOption = resolveCategoryIconOption(
    selectedParent ?? { iconKey: null },
    null
  )
  const InheritedIcon = inheritedIconOption.icon

  const colorOptions = mergeCategoryColorMetadata(categoryMetadata?.colors)
  const iconOptions = mergeCategoryIconMetadata(categoryMetadata?.icons)
  const visibleColorOptions = colorOptions.slice(0, VISIBLE_METADATA_OPTIONS)
  const overflowColorOptions = colorOptions.slice(VISIBLE_METADATA_OPTIONS)
  const visibleIconOptions = iconOptions.slice(0, VISIBLE_METADATA_OPTIONS)
  const overflowIconOptions = iconOptions.slice(VISIBLE_METADATA_OPTIONS)
  const isSelectedColorInOverflow = overflowColorOptions.some(
    (option) => option.value === selectedColor
  )
  const isSelectedIconInOverflow = overflowIconOptions.some(
    (option) => option.value === selectedIcon
  )

  // `null` é "herdar do pai": deixa de ser uma escolha própria.
  const setColor = (value: string | null) => {
    userChoices.current = { ...userChoices.current, color: value !== null }
    form.setValue('color', value, {
      shouldDirty: true,
      shouldValidate: true,
    })
  }

  const setIcon = (value: string | null) => {
    userChoices.current = { ...userChoices.current, icon: value !== null }
    form.setValue('icon', value, {
      shouldDirty: true,
      shouldValidate: true,
    })
  }

  const handleParentChange = (nextParentId: string | null) => {
    const previousParentId = form.getValues('parentId')
    const chosen = userChoices.current

    form.setValue('parentId', nextParentId, {
      shouldDirty: true,
      shouldValidate: true,
    })

    const nextParent = nextParentId
      ? (eligibleParentCategories.find((item) => item.id === nextParentId) ??
        null)
      : null

    if (state?.mode === 'create') {
      if (previousParentId === null && nextParentId !== null) {
        if (!chosen.color) {
          form.setValue('color', null, { shouldValidate: true })
        }
        if (!chosen.icon) {
          form.setValue('icon', null, { shouldValidate: true })
        }
        if (!chosen.includeInReports && nextParent) {
          form.setValue('includeInReports', nextParent.includeInReports, {
            shouldValidate: true,
          })
        }
        return
      }

      if (previousParentId !== null && nextParentId !== null) {
        if (!chosen.includeInReports && nextParent) {
          form.setValue('includeInReports', nextParent.includeInReports, {
            shouldValidate: true,
          })
        }
        return
      }

      if (nextParentId === null) {
        if (form.getValues('color') === null) {
          form.setValue('color', getDefaultCategoryColor(managementType), {
            shouldValidate: true,
          })
        }
        if (form.getValues('icon') === null) {
          form.setValue('icon', getDefaultCategoryIcon(managementType), {
            shouldValidate: true,
          })
        }
        if (!chosen.includeInReports) {
          form.setValue('includeInReports', true, { shouldValidate: true })
        }
      }
      return
    }

    if (state?.mode === 'edit' && nextParentId === null) {
      if (form.getValues('color') === null) {
        const resolved = resolveCategoryColorOption(
          state.category,
          state.parent,
          managementType
        )
        form.setValue('color', resolved.value, {
          shouldDirty: false,
          shouldValidate: true,
        })
      }
      if (form.getValues('icon') === null) {
        const resolved = resolveCategoryIconOption(state.category, state.parent)
        form.setValue('icon', resolved.value, {
          shouldDirty: false,
          shouldValidate: true,
        })
      }
    }
  }

  const handleSubmit = form.handleSubmit((values) => {
    const normalizedParentId = values.parentId ?? null

    if (state?.mode === 'edit') {
      const dto: UpdateCategoryDto = {
        parentId: normalizedParentId,
        displayName: values.displayName,
        description: values.description ?? null,
        colorToken: normalizedParentId
          ? (values.color ?? null)
          : (values.color ?? getDefaultCategoryColor(managementType)),
        iconKey: normalizedParentId
          ? (values.icon ?? null)
          : (values.icon ?? getDefaultCategoryIcon(managementType)),
        includeInReports: values.includeInReports,
        sortOrder: values.sortOrder,
      }

      updateCategoryMutation.mutate(
        { categoryId: state.category.id, dto },
        { onSuccess: () => onOpenChange(false) }
      )
      return
    }

    if (state?.mode === 'create') {
      const dto: CreateCategoryDto = {
        parentId: normalizedParentId,
        displayName: values.displayName,
        type: state.type,
        description: values.description ?? null,
        colorToken: normalizedParentId
          ? (values.color ?? null)
          : (values.color ?? getDefaultCategoryColor(state.type)),
        iconKey: normalizedParentId
          ? (values.icon ?? null)
          : (values.icon ?? getDefaultCategoryIcon(state.type)),
        includeInReports: values.includeInReports,
        sortOrder: values.sortOrder,
      }

      createCategoryMutation.mutate(dto, {
        onSuccess: (created) => {
          onCreated?.(created)
          onOpenChange(false)
        },
      })
    }
  })

  const sheetTitle = isEditing
    ? isSubcategoryMode
      ? 'Editar subcategoria'
      : 'Editar categoria'
    : isSubcategoryMode
      ? 'Nova subcategoria'
      : 'Nova categoria'

  const sheetDescription = isEditing
    ? isSubcategoryMode
      ? 'Atualize nome, categoria pai, aparência e participação nos relatórios.'
      : 'Atualize nome, hierarquia, visual e participação nos relatórios.'
    : isSubcategoryMode && selectedParent
      ? `Esta subcategoria ficará organizada dentro de ${selectedParent.displayName}.`
      : 'Organize lançamentos com uma categoria clara e fácil de encontrar.'

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto border-border bg-card p-6 text-foreground sm:max-w-xl">
        <SheetHeader className="p-0 pr-8 text-left">
          <SheetTitle className="text-foreground">{sheetTitle}</SheetTitle>
          <SheetDescription className="text-muted-foreground">
            {sheetDescription}
          </SheetDescription>
        </SheetHeader>

        <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
          <CategoryFormField
            label="Nome"
            error={form.formState.errors.displayName?.message}
          >
            <Input
              className={inputClassName}
              placeholder={
                isSubcategoryMode
                  ? 'Ex.: Supermercado, Restaurante, Combustível'
                  : 'Ex.: Alimentação, Salário, Mercado'
              }
              {...form.register('displayName')}
            />
          </CategoryFormField>

          <CategoryFormField
            label="Categoria pai"
            error={form.formState.errors.parentId?.message}
          >
            <CategoryCombobox
              categories={eligibleParentCategories}
              value={selectedParentId}
              onValueChange={handleParentChange}
              rootsOnly
              excludeCategoryId={isEditing ? state.category.id : undefined}
              allOption={{
                value: '__root__',
                label: 'Nenhuma (Categoria principal)',
                description: 'Fica no primeiro nível de organização',
              }}
              ariaLabel="Categoria pai"
              searchPlaceholder="Buscar categoria principal..."
              emptyMessage="Nenhuma categoria principal encontrada."
              disabled={isParentSelectionLocked || isPending}
              isLoading={
                isLoadingParents && eligibleParentCategories.length === 0
              }
              invalid={Boolean(form.formState.errors.parentId)}
            />
            {isParentSelectionLocked ? (
              <p className="text-xs leading-5 text-muted-foreground">
                Esta categoria possui subcategorias e não pode virar
                subcategoria.
              </p>
            ) : null}
          </CategoryFormField>

          <CategoryFormField
            label="Descrição"
            error={form.formState.errors.description?.message}
          >
            <Textarea
              className="min-h-24 rounded-xl border-border bg-secondary text-foreground placeholder:text-muted-foreground focus-visible:ring-ring focus-visible:ring-offset-secondary"
              placeholder="Opcional. Use para explicar quando usar esta categoria."
              {...form.register('description')}
            />
          </CategoryFormField>

          <CategoryFormField label="Cor">
            {isSubcategoryMode ? (
              <button
                type="button"
                className={cn(
                  'mb-2 flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-left text-sm transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary',
                  selectedColor === null
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-secondary text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-foreground'
                )}
                onClick={() => setColor(null)}
                aria-label={`Herdar da categoria pai para cor (${inheritedColorOption.label})`}
                aria-pressed={selectedColor === null}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: inheritedColorOption.hex }}
                    aria-hidden="true"
                  >
                    {selectedColor === null ? (
                      <Check className="h-3.5 w-3.5 text-foreground" />
                    ) : null}
                  </span>
                  <span className="min-w-0 truncate font-medium">
                    Herdar da categoria pai
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {inheritedColorOption.label}
                </span>
              </button>
            ) : null}

            <div className="grid grid-cols-6 gap-2">
              {visibleColorOptions.map((option) => {
                const isSelected = selectedColor === option.value

                return (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      'flex h-12 w-full items-center justify-center rounded-2xl border transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary',
                      isSelected
                        ? 'border-primary bg-primary/15'
                        : 'border-border bg-secondary hover:border-primary/60 hover:bg-accent'
                    )}
                    onClick={() => setColor(option.value)}
                    aria-label={`Cor ${option.label}`}
                    aria-pressed={isSelected}
                    title={option.label}
                  >
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                      style={{ backgroundColor: option.hex }}
                      aria-hidden="true"
                    >
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 text-foreground" />
                      ) : null}
                    </span>
                  </button>
                )
              })}

              {overflowColorOptions.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className={cn(
                        'h-12 w-full rounded-2xl border-border bg-secondary text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-foreground',
                        isSelectedColorInOverflow &&
                          'border-primary bg-primary/15 text-foreground'
                      )}
                      aria-label="Mais cores"
                      title="Mais cores"
                    >
                      <Ellipsis className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-64 rounded-2xl border-border bg-card p-2 text-foreground"
                  >
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Outras cores
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator className="bg-border" />
                    <div className="grid grid-cols-2 gap-1">
                      {overflowColorOptions.map((option) => {
                        const isSelected = selectedColor === option.value

                        return (
                          <DropdownMenuItem
                            key={option.value}
                            className="rounded-xl focus:bg-accent focus:text-foreground"
                            onSelect={() => setColor(option.value)}
                            title={option.label}
                          >
                            <span
                              className="h-4 w-4 rounded-full"
                              style={{ backgroundColor: option.hex }}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 truncate">
                              {option.label}
                            </span>
                            {isSelected ? (
                              <Check className="ml-auto h-3.5 w-3.5" />
                            ) : null}
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </CategoryFormField>

          <CategoryFormField label="Ícone">
            {isSubcategoryMode ? (
              <button
                type="button"
                className={cn(
                  'mb-2 flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-left text-sm transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary',
                  selectedIcon === null
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-secondary text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-foreground'
                )}
                onClick={() => setIcon(null)}
                aria-label={`Herdar da categoria pai para ícone (${inheritedIconOption.label})`}
                aria-pressed={selectedIcon === null}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <InheritedIcon
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate font-medium">
                    Herdar da categoria pai
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {inheritedIconOption.label}
                </span>
              </button>
            ) : null}

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {visibleIconOptions.map((option) => {
                const Icon = option.icon
                const isSelected = selectedIcon === option.value

                return (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      'flex h-11 w-full min-w-0 items-center gap-2 rounded-2xl border px-3 text-left text-sm transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary',
                      isSelected
                        ? 'border-primary bg-primary/15 text-foreground'
                        : 'border-border bg-secondary text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-foreground'
                    )}
                    onClick={() => setIcon(option.value)}
                    aria-pressed={isSelected}
                    title={option.label}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">{option.label}</span>
                  </button>
                )
              })}

              {overflowIconOptions.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        'h-11 w-full justify-center rounded-2xl border-border bg-secondary px-3 text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-foreground',
                        isSelectedIconInOverflow &&
                          'border-primary bg-primary/15 text-foreground'
                      )}
                      aria-label="Mais ícones"
                      title="Mais ícones"
                    >
                      <Ellipsis
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-72 rounded-2xl border-border bg-card p-2 text-foreground"
                  >
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Outros ícones
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator className="bg-border" />
                    <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                      {overflowIconOptions.map((option) => {
                        const Icon = option.icon
                        const isSelected = selectedIcon === option.value

                        return (
                          <DropdownMenuItem
                            key={option.value}
                            className="rounded-xl focus:bg-accent focus:text-foreground"
                            onSelect={() => setIcon(option.value)}
                            title={option.label}
                          >
                            <Icon
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 truncate">
                              {option.label}
                            </span>
                            {isSelected ? (
                              <Check className="ml-auto h-3.5 w-3.5" />
                            ) : null}
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </CategoryFormField>

          <CategoryFormField
            label="Ordem"
            error={form.formState.errors.sortOrder?.message}
          >
            <Input
              className={cn(inputClassName, 'numeric')}
              inputMode="numeric"
              placeholder="0"
              {...form.register('sortOrder')}
            />
          </CategoryFormField>

          <label className="group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-border bg-secondary p-4 transition hover:border-state-info/50 hover:bg-accent has-[:checked]:border-state-info has-[:checked]:bg-state-info/10">
            <input
              type="checkbox"
              className="peer sr-only"
              {...form.register('includeInReports', {
                onChange: () => {
                  userChoices.current = {
                    ...userChoices.current,
                    includeInReports: true,
                  }
                },
              })}
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                Incluir nos relatórios
              </span>
              <span className="block text-xs leading-5 text-muted-foreground">
                Use esta categoria em análises e resumos financeiros.
              </span>
            </span>
            <span
              className="relative inline-flex h-7 w-12 shrink-0 rounded-full border border-border bg-card transition after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-muted-foreground after:transition peer-checked:border-state-info peer-checked:bg-state-info peer-checked:after:translate-x-5 peer-checked:after:bg-foreground"
              aria-hidden="true"
            />
          </label>

          {errorPresentation ? (
            <ApiErrorAlert error={errorPresentation} />
          ) : null}

          <SheetFooter className="gap-2 px-0 pb-0 pt-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-xl border-border bg-secondary text-foreground hover:bg-accent hover:text-foreground"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="h-10 rounded-xl bg-primary px-4 text-primary-foreground hover:bg-primary/90"
              disabled={isPending}
            >
              {isPending
                ? 'Salvando...'
                : isSubcategoryMode
                  ? 'Salvar subcategoria'
                  : 'Salvar categoria'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}

const getCategoryFormDefaults = (
  state: CategorySheetState
): CategoryFormValues => {
  if (state?.mode === 'edit') {
    const type: CategoryManagementType =
      state.category.type === 'INCOME' ? 'INCOME' : 'EXPENSE'
    const isChild = isSubcategory(state.category)
    const ownColor = getCategoryColorToken(state.category)
    const ownIcon = getCategoryIconKey(state.category)

    return {
      parentId: state.category.parentId ?? null,
      displayName: state.category.displayName,
      description: state.category.description ?? null,
      color: isChild
        ? ownColor
          ? getCategoryColorOption(ownColor, type).value
          : null
        : getCategoryColorOption(ownColor, type).value,
      icon: isChild
        ? ownIcon
          ? getCategoryIconOption(ownIcon).value
          : null
        : getCategoryIconOption(ownIcon).value,
      includeInReports: state.category.includeInReports,
      sortOrder: state.category.sortOrder,
    }
  }

  const type = state?.mode === 'create' ? state.type : 'EXPENSE'
  const initialParent = state?.mode === 'create' ? state.initialParent : null

  if (initialParent) {
    return {
      parentId: initialParent.id,
      displayName: '',
      description: null,
      color: null,
      icon: null,
      includeInReports: initialParent.includeInReports,
      sortOrder: 0,
    }
  }

  return {
    parentId: null,
    displayName: '',
    description: null,
    color: getDefaultCategoryColor(type),
    icon: getDefaultCategoryIcon(type),
    includeInReports: true,
    sortOrder: 0,
  }
}
