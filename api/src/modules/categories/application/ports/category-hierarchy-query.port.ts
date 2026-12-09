export abstract class CategoryHierarchyQueryPort {
  abstract findSubcategoryIdsByParentId(parentId: string, userId: string): Promise<string[]>;
}
