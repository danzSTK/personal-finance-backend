import { CategoryHierarchyQueryPort } from '@/modules/categories/application/ports';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';

@Injectable()
export class CategoryHierarchyQueryAdapter implements CategoryHierarchyQueryPort {
  constructor(private readonly categoryRepository: ICategoryRepository) {}

  findSubcategoryIdsByParentId(parentId: string, userId: string): Promise<string[]> {
    return this.categoryRepository.findSubcategoryIdsByParentId(parentId, userId);
  }
}
