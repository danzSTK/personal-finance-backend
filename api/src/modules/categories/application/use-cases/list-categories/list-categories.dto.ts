import { CategoryType } from '@/common/models/enums';
import { CategoryTreeItem } from '@/modules/categories/domain/repositories/category.repository.interface';

export interface ListCategoriesUseCaseInput {
  userId: string;
  includeArchived?: boolean;
  type?: CategoryType;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListCategoriesUseCaseOutput {
  items: CategoryTreeItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
