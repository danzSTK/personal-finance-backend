import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { showApiErrorToast } from '@/shared/errors'
import { toast } from '@/shared/hooks/use-toast'
import {
  CATEGORY_API_ENDPOINTS,
  CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES,
  CATEGORY_QUERY_KEYS,
} from '../constants/category.constants'
import type {
  Category,
  CreateCategoryDto,
  DeleteCategoryWithMergeDto,
  UpdateCategoryDto,
} from '../types/category.types'
import { isSubcategory } from '../utils/category.utils'

const categoryPath = (categoryId: string) =>
  `${CATEGORY_API_ENDPOINTS.categories}/${categoryId}`

const useInvalidateCategories = () => {
  const queryClient = useQueryClient()

  return () => {
    void queryClient.invalidateQueries({
      queryKey: CATEGORY_QUERY_KEYS.categories,
      exact: false,
    })
    void queryClient.invalidateQueries({
      queryKey: CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets,
      exact: false,
    })
  }
}

export const useCreateCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async (dto: CreateCategoryDto) => {
      const { data } = await api.post<Category>(
        CATEGORY_API_ENDPOINTS.categories,
        dto
      )
      return data
    },
    onSuccess: (category) => {
      void invalidateCategories()
      const isChild = isSubcategory(category)
      toast({
        title: isChild ? 'Subcategoria criada' : 'Categoria criada',
        description: isChild
          ? `${category.displayName} já está disponível na categoria principal.`
          : `${category.displayName} já está disponível.`,
      })
    },
  })
}

export const useUpdateCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async ({
      categoryId,
      dto,
    }: {
      categoryId: string
      dto: UpdateCategoryDto
    }) => {
      const { data } = await api.patch<Category>(categoryPath(categoryId), dto)
      return data
    },
    onSuccess: (category) => {
      void invalidateCategories()
      toast({
        title: 'Categoria atualizada',
        description: `${category.displayName} foi salva com sucesso.`,
      })
    },
  })
}

export const usePromoteCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async (categoryId: string) => {
      const dto: UpdateCategoryDto = { parentId: null }
      const { data } = await api.patch<Category>(categoryPath(categoryId), dto)
      return data
    },
    onSuccess: (category) => {
      void invalidateCategories()
      toast({
        title: 'Subcategoria promovida',
        description: `${category.displayName} agora é uma categoria principal.`,
      })
    },
    onError: (error) => showApiErrorToast(error, 'categories.update'),
  })
}

export const useArchiveCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async (categoryId: string) => {
      await api.patch(`${categoryPath(categoryId)}/archive`)
    },
    onSuccess: () => {
      void invalidateCategories()
      toast({
        title: 'Categoria arquivada',
        description: 'Ela pode ser restaurada pela visualização de arquivadas.',
      })
    },
    onError: (error) => showApiErrorToast(error, 'categories.archive'),
  })
}

export const useUnarchiveCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async (categoryId: string) => {
      await api.patch(`${categoryPath(categoryId)}/unarchive`)
    },
    onSuccess: () => {
      void invalidateCategories()
      toast({
        title: 'Categoria restaurada',
        description: 'Ela voltou para a lista de categorias ativas.',
      })
    },
    onError: (error) => showApiErrorToast(error, 'categories.unarchive'),
  })
}

export const useDeleteCategory = () => {
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async (categoryId: string) => {
      await api.delete(categoryPath(categoryId))
    },
    onSuccess: () => {
      void invalidateCategories()
      toast({
        title: 'Categoria excluída',
        description: 'Ela não aparece mais na sua organização financeira.',
      })
    },
  })
}

export const useDeleteCategoryWithMerge = () => {
  const queryClient = useQueryClient()
  const invalidateCategories = useInvalidateCategories()

  return useMutation({
    mutationFn: async ({
      categoryId,
      dto,
    }: {
      categoryId: string
      dto: DeleteCategoryWithMergeDto
    }) => {
      await api.post(`${categoryPath(categoryId)}/delete-with-merge`, dto)
    },
    onSuccess: () => {
      void invalidateCategories()
      void queryClient.invalidateQueries({
        queryKey: CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions,
        exact: false,
      })
      toast({
        title: 'Categoria excluída',
        description:
          'Os lançamentos e orçamentos compatíveis foram movidos para a categoria escolhida.',
      })
    },
  })
}
