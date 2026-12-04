import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCategorySubcategories1789200000000 implements MigrationInterface {
  name = 'AddCategorySubcategories1789200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "categories" ADD COLUMN "parent_id" uuid NULL`);

    await queryRunner.query(`
      ALTER TABLE "categories"
      ADD CONSTRAINT "CHK_categories_parent_not_self"
      CHECK ("parent_id" IS NULL OR "parent_id" <> "id")
    `);

    await queryRunner.query(`
      ALTER TABLE "categories"
      ADD CONSTRAINT "FK_categories_parent"
      FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE NO ACTION
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_categories_parent_user"
      ON "categories" ("parent_id", "user_id")
      WHERE "parent_id" IS NOT NULL
    `);

    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_categories_user_type_name_not_archived"`);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_categories_user_type_name_not_archived"
      ON "categories" ("user_id", "type", "parent_id", "name")
      NULLS NOT DISTINCT
      WHERE "is_archived" = false
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "validate_category_hierarchy"()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      AS $$
      DECLARE
        v_parent RECORD;
      BEGIN
        IF NEW.parent_id IS NOT NULL THEN
          IF NEW.is_system = true OR NEW.type IN ('TRANSFER', 'ADJUSTMENT') THEN
            RAISE EXCEPTION 'System or technical category cannot be a subcategory';
          END IF;

          SELECT id, user_id, type, is_system, parent_id, is_archived
          INTO v_parent
          FROM "categories"
          WHERE id = NEW.parent_id
          FOR SHARE;

          IF NOT FOUND THEN
            RAISE EXCEPTION 'Category parent not found';
          END IF;

          IF v_parent.user_id <> NEW.user_id THEN
            RAISE EXCEPTION 'Category parent must belong to the same user';
          END IF;

          IF v_parent.type <> NEW.type THEN
            RAISE EXCEPTION 'Category parent must have the same type';
          END IF;

          IF v_parent.is_system = true OR v_parent.type IN ('TRANSFER', 'ADJUSTMENT') THEN
            RAISE EXCEPTION 'Category parent cannot be a system or technical category';
          END IF;

          IF v_parent.parent_id IS NOT NULL THEN
            RAISE EXCEPTION 'Category hierarchy maximum depth of 2 levels exceeded';
          END IF;

          IF NEW.is_archived = false AND v_parent.is_archived = true THEN
            RAISE EXCEPTION 'Cannot create or activate a subcategory under an archived parent category';
          END IF;

          IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM "categories" WHERE parent_id = NEW.id) THEN
            RAISE EXCEPTION 'Cannot demote a category that already has subcategories';
          END IF;
        END IF;

        IF TG_OP = 'UPDATE' AND (
          NEW.user_id IS DISTINCT FROM OLD.user_id OR
          NEW.type IS DISTINCT FROM OLD.type OR
          NEW.is_system IS DISTINCT FROM OLD.is_system
        ) THEN
          IF EXISTS (SELECT 1 FROM "categories" WHERE parent_id = NEW.id) THEN
            RAISE EXCEPTION 'Cannot change user_id, type or is_system of a category that has subcategories';
          END IF;
        END IF;

        IF TG_OP = 'UPDATE' AND NEW.is_archived = true AND OLD.is_archived IS DISTINCT FROM NEW.is_archived THEN
          IF EXISTS (
            SELECT 1
            FROM "categories"
            WHERE parent_id = NEW.id
              AND is_archived = false
          ) THEN
            RAISE EXCEPTION 'Cannot archive a category that has active subcategories';
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trg_categories_validate_hierarchy"
      BEFORE INSERT OR UPDATE OF "parent_id", "user_id", "type", "is_system", "is_archived"
      ON "categories"
      FOR EACH ROW
      EXECUTE FUNCTION "validate_category_hierarchy"()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count: subcategoryCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS "count" FROM "categories" WHERE "parent_id" IS NOT NULL`,
    )) as Array<{ count: number }>;

    if (subcategoryCount > 0) {
      throw new Error(
        `Cannot revert AddCategorySubcategories1789200000000 while ${subcategoryCount} subcategory row(s) exist. Promote or remove subcategories before downgrading (in production, keep the expanded schema and roll back application code only).`,
      );
    }

    const duplicates = (await queryRunner.query(`
      SELECT 1
      FROM "categories"
      WHERE "is_archived" = false
      GROUP BY "user_id", "type", "name"
      HAVING COUNT(*) > 1
      LIMIT 1
    `)) as Array<unknown>;

    if (duplicates.length > 0) {
      throw new Error(
        'Cannot revert AddCategorySubcategories1789200000000 while duplicate active category names exist for the same (user_id, type, name). Resolve duplicates before downgrading.',
      );
    }

    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_categories_validate_hierarchy" ON "categories"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS "validate_category_hierarchy"()`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_categories_parent_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_categories_user_type_name_not_archived"`);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_categories_user_type_name_not_archived"
      ON "categories" ("user_id", "type", "name")
      WHERE "is_archived" = false
    `);

    await queryRunner.query(`ALTER TABLE "categories" DROP CONSTRAINT IF EXISTS "FK_categories_parent"`);
    await queryRunner.query(`ALTER TABLE "categories" DROP CONSTRAINT IF EXISTS "CHK_categories_parent_not_self"`);
    await queryRunner.query(`ALTER TABLE "categories" DROP COLUMN IF EXISTS "parent_id"`);
  }
}
