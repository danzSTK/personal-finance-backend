import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { CategoryMapper } from '@/modules/categories/infrastructure/mappers/category.mapper';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';

describe('CategoryMapper', () => {
  const categoryId = '11111111-1111-4111-a111-111111111111';
  const userId = '22222222-2222-4222-a222-222222222222';
  const parentId = '33333333-3333-4333-a333-333333333333';
  const now = new Date('2026-12-04T12:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('toDomain and toOrm', () => {
    it('maps root category round-trip preserving parentId null', () => {
      const ormEntity = Object.assign(new CategoryOrmEntity(), {
        id: categoryId,
        user_id: userId,
        parent_id: null,
        name: 'alimentacao',
        display_name: 'Alimentação',
        description: null,
        type: CategoryType.EXPENSE,
        color_token: ColorToken.ORANGE,
        icon_key: IconKey.UTENSILS,
        is_system: false,
        include_in_reports: true,
        is_archived: false,
        archived_at: null,
        sort_order: 10,
        created_at: now,
        updated_at: now,
      });

      const domain = CategoryMapper.toDomain(ormEntity);
      expect(domain.parentId).toBeNull();
      expect(domain.isRoot).toBe(true);

      const ormPayload = CategoryMapper.toOrm(domain);
      expect(ormPayload.parent_id).toBeNull();
      expect(ormPayload.id).toBe(categoryId);
      expect(ormPayload.user_id).toBe(userId);
    });

    it('maps subcategory round-trip preserving parentId UUID', () => {
      const domain = Category.reconstitute(
        {
          userId,
          parentId,
          name: 'restaurantes',
          displayName: 'Restaurantes',
          description: 'Refeições fora',
          type: CategoryType.EXPENSE,
          colorToken: null,
          iconKey: null,
          isSystem: false,
          includeInReports: true,
          isArchived: false,
          archivedAt: null,
          sortOrder: 20,
          createdAt: now,
          updatedAt: now,
        },
        categoryId,
      );

      const ormPayload = CategoryMapper.toOrm(domain);
      expect(ormPayload.parent_id).toBe(parentId);

      const ormEntity = Object.assign(new CategoryOrmEntity(), ormPayload);
      const mappedDomain = CategoryMapper.toDomain(ormEntity);

      expect(mappedDomain.parentId).toBe(parentId);
      expect(mappedDomain.isSubcategory).toBe(true);
      expect(mappedDomain.displayName).toBe('Restaurantes');
    });
  });
});
