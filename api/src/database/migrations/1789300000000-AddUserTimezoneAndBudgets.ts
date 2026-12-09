import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserTimezoneAndBudgets1789300000000 implements MigrationInterface {
  name = 'AddUserTimezoneAndBudgets1789300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "timezone" varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo'
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ADD CONSTRAINT "CHK_users_timezone_format"
      CHECK ("timezone" ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$') NOT VALID
    `);

    await queryRunner.query(`
      CREATE TABLE "budgets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "category_id" uuid NOT NULL,
        "year_month" varchar(7) NOT NULL,
        "limit_cents" bigint NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_budgets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_budgets_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_budgets_category"
          FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION,
        CONSTRAINT "UQ_budgets_user_category_month"
          UNIQUE ("user_id", "category_id", "year_month"),
        CONSTRAINT "CHK_budgets_limit_cents"
          CHECK ("limit_cents" > 0),
        CONSTRAINT "CHK_budgets_year_month"
          CHECK ("year_month" ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$')
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_budgets_user_month"
      ON "budgets" ("user_id", "year_month")
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_budgets_category_user_month"
      ON "budgets" ("category_id", "user_id", "year_month")
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trg_budgets_updated_at"
      BEFORE UPDATE ON "budgets"
      FOR EACH ROW
      EXECUTE FUNCTION "set_updated_at"()
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "validate_budget_integrity"()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      AS $$
      DECLARE
        v_initial_parent_id uuid;
        v_category RECORD;
        v_parent_limit bigint;
        v_children_sum bigint;
      BEGIN
        SELECT parent_id
        INTO v_initial_parent_id
        FROM "categories"
        WHERE id = NEW.category_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Budget category not found';
        END IF;

        -- Lock determinístico em ordem crescente de UUID (evita deadlock e serializa write-skew na família)
        IF v_initial_parent_id IS NOT NULL THEN
          PERFORM id
          FROM "categories"
          WHERE id IN (NEW.category_id, v_initial_parent_id)
          ORDER BY id ASC
          FOR UPDATE;
        ELSE
          PERFORM id
          FROM "categories"
          WHERE id = NEW.category_id
          FOR UPDATE;
        END IF;

        SELECT id, user_id, type, is_system, is_archived, parent_id
        INTO v_category
        FROM "categories"
        WHERE id = NEW.category_id;

        -- Se parent_id mudou concorrentemente antes do lock, garantir lock do parent atual
        IF v_category.parent_id IS DISTINCT FROM v_initial_parent_id AND v_category.parent_id IS NOT NULL THEN
          PERFORM id
          FROM "categories"
          WHERE id = v_category.parent_id
          FOR UPDATE;
        END IF;

        IF v_category.user_id <> NEW.user_id THEN
          RAISE EXCEPTION 'Budget category must belong to the same user';
        END IF;

        IF v_category.type <> 'EXPENSE' OR v_category.is_system = true THEN
          RAISE EXCEPTION 'Budgets are only allowed for user-managed EXPENSE categories';
        END IF;

        IF v_category.is_archived = true THEN
          RAISE EXCEPTION 'Cannot create or update a budget for an archived category';
        END IF;

        IF v_category.parent_id IS NULL THEN
          -- Categoria raiz: soma de filhas orçadas no mesmo mês não pode exceder NEW.limit_cents
          SELECT COALESCE(SUM(b.limit_cents), 0)::bigint
          INTO v_children_sum
          FROM "budgets" b
          INNER JOIN "categories" c ON c.id = b.category_id
          WHERE b.user_id = NEW.user_id
            AND b.year_month = NEW.year_month
            AND c.parent_id = NEW.category_id
            AND b.id <> NEW.id;

          IF v_children_sum > NEW.limit_cents THEN
            RAISE EXCEPTION 'Parent budget limit (%) cannot be lower than sum of subcategory budgets (%)',
              NEW.limit_cents, v_children_sum;
          END IF;
        ELSE
          -- Subcategoria: se a Pai tiver orçamento no mesmo mês, soma(irmãs + NEW) <= parentLimit
          SELECT b.limit_cents
          INTO v_parent_limit
          FROM "budgets" b
          WHERE b.user_id = NEW.user_id
            AND b.category_id = v_category.parent_id
            AND b.year_month = NEW.year_month;

          IF FOUND THEN
            SELECT COALESCE(SUM(b.limit_cents), 0)::bigint
            INTO v_children_sum
            FROM "budgets" b
            INNER JOIN "categories" c ON c.id = b.category_id
            WHERE b.user_id = NEW.user_id
              AND b.year_month = NEW.year_month
              AND c.parent_id = v_category.parent_id
              AND b.id <> NEW.id;

            IF (v_children_sum + NEW.limit_cents) > v_parent_limit THEN
              RAISE EXCEPTION 'Sum of subcategory budgets (%) exceeds parent budget limit (%)',
                (v_children_sum + NEW.limit_cents), v_parent_limit;
            END IF;
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trg_budgets_validate_integrity"
      BEFORE INSERT OR UPDATE OF "user_id", "category_id", "year_month", "limit_cents"
      ON "budgets"
      FOR EACH ROW
      EXECUTE FUNCTION "validate_budget_integrity"()
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "validate_category_budget_integrity"()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      AS $$
      DECLARE
        v_conflict RECORD;
      BEGIN
        IF (
          NEW.user_id IS DISTINCT FROM OLD.user_id OR
          NEW.type IS DISTINCT FROM OLD.type OR
          NEW.is_system IS DISTINCT FROM OLD.is_system
        ) THEN
          IF EXISTS (SELECT 1 FROM "budgets" WHERE category_id = NEW.id)
             AND (NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.type <> 'EXPENSE' OR NEW.is_system = true) THEN
            RAISE EXCEPTION 'Cannot change user_id, type or is_system of a category that has budgets';
          END IF;
        END IF;

        IF NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
          PERFORM id
          FROM "categories"
          WHERE id = NEW.parent_id
          FOR UPDATE;

          SELECT
            b_parent.year_month,
            b_parent.limit_cents AS parent_limit_cents,
            (COALESCE(SUM(b_child.limit_cents), 0) + b_moved.limit_cents)::bigint AS projected_children_sum_cents
          INTO v_conflict
          FROM "budgets" b_moved
          INNER JOIN "budgets" b_parent
            ON b_parent.user_id = NEW.user_id
           AND b_parent.category_id = NEW.parent_id
           AND b_parent.year_month = b_moved.year_month
          LEFT JOIN "categories" c_child
            ON c_child.user_id = NEW.user_id
           AND c_child.parent_id = NEW.parent_id
           AND c_child.id <> NEW.id
          LEFT JOIN "budgets" b_child
            ON b_child.user_id = NEW.user_id
           AND b_child.category_id = c_child.id
           AND b_child.year_month = b_moved.year_month
          WHERE b_moved.user_id = NEW.user_id
            AND b_moved.category_id = NEW.id
          GROUP BY b_parent.year_month, b_parent.limit_cents, b_moved.limit_cents
          HAVING (COALESCE(SUM(b_child.limit_cents), 0) + b_moved.limit_cents) > b_parent.limit_cents
          LIMIT 1;

          IF FOUND THEN
            RAISE EXCEPTION 'Moving category under parent exceeds parent budget limit in % (% > %)',
              v_conflict.year_month, v_conflict.projected_children_sum_cents, v_conflict.parent_limit_cents;
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trg_categories_validate_budget_integrity"
      BEFORE UPDATE OF "user_id", "type", "is_system", "parent_id"
      ON "categories"
      FOR EACH ROW
      EXECUTE FUNCTION "validate_category_budget_integrity"()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count: budgetCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS "count" FROM "budgets"`,
    )) as Array<{ count: number }>;

    if (budgetCount > 0) {
      throw new Error(
        `Cannot revert AddUserTimezoneAndBudgets1789300000000 while ${budgetCount} budget row(s) exist. Remove budgets before downgrading (in production, keep the expanded schema and roll back application code only).`,
      );
    }

    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_categories_validate_budget_integrity" ON "categories"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS "validate_category_budget_integrity"()`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_budgets_validate_integrity" ON "budgets"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS "validate_budget_integrity"()`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_budgets_updated_at" ON "budgets"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_budgets_category_user_month"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_budgets_user_month"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "budgets"`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CHK_users_timezone_format"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "timezone"`);
  }
}
