import { Category } from '@/modules/categories/domain/entities/category.entity';

export interface GetCategoryUseCaseInput {
  userId: string;
  categoryId: string;
  includeArchived?: boolean;
}

export interface GetCategoryUseCaseOutput {
  category: Category;
  children?: Category[];
}
